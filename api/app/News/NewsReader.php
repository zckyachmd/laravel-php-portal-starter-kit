<?php

namespace App\News;

use App\Access\AdmissionAccess;
use App\Auth\PortalSession;
use App\Inbox\AccountNoticeType;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPolicy;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Authorized current-scope projection only. No inbox, provider delivery or public route binding. */
final class NewsReader
{
    public function __construct(
        private readonly AddonPolicy $policy,
        private readonly AdmissionAccess $admission,
        private readonly PortalSession $portal,
        private readonly InstallationProfile $installation,
        private readonly NewsCurrentEligibility $eligibility,
    ) {}

    /** @return list<array<string,mixed>> */
    public function listing(Request $request, int $limit = 20, string $search = '', string $audience = 'all', bool $unread = false): array
    {
        abort_unless($limit >= 1 && $limit <= 50, 422);
        [$query, $context] = $this->authorizedQuery($request);
        if ($search !== '') {
            $query->whereRaw("LOWER(announcement.title) LIKE ? ESCAPE '!'", ['%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%']);
        }
        if (in_array($audience, ['global', 'teams'], true)) {
            $query->where('announcement.scope_kind', $audience);
        }
        if ($unread) {
            $query->whereNotNull('owned_notice.id')->whereNull('owned_notice.read_at');
        }
        $rows = $query->orderByDesc('announcement.pinned')->orderByDesc('announcement.published_at')
            ->orderBy('announcement.id')->limit($limit)->get()
            ->map(fn (stdClass $row): array => $this->projection($row, $context['team']))->all();
        $this->assertCurrent($request, $context, array_column($rows, 'id'));

        return $rows;
    }

    /** @return array<string,mixed> */
    public function detail(Request $request, string $id): array
    {
        abort_unless(Str::isUuid($id), 404);
        [$query, $context] = $this->authorizedQuery($request);
        $row = $query->where('announcement.id', $id)->first();
        abort_unless($row !== null, 404);

        $result = [...$this->projection($row, $context['team']), 'body_markdown' => $row->body_markdown];
        $this->assertCurrent($request, $context, [$id]);

        return $result;
    }

    /** @return list<array<string,mixed>> */
    public function dashboard(Request $request): array
    {
        return $this->listing($request, NewsDraft::MAX_DASHBOARD_ITEMS);
    }

    /** @param list<string> $ids */
    public function markRead(Request $request, array $ids): void
    {
        [$visible, $context] = $this->authorizedQuery($request);
        $rows = $visible->whereIn('announcement.id', array_values(array_unique($ids)))->get();
        abort_unless($rows->count() === count(array_unique($ids)), 404);
        $this->assertCurrent($request, $context, array_values(array_unique($ids)));
        $notices = $rows->pluck('owned_notice_id')->filter()->all();
        DB::table('account_notices')->where('user_id', $context['actor'])->where('type', AccountNoticeType::NewsPublished->value)
            ->whereIn('id', $notices)->whereNull('read_at')->update(['read_at' => now()]);
    }

    /** @return array{Builder,array{version:int,actor:int,global:bool,team_allowed:bool,team:?array{id:string,name:string}}} */
    private function authorizedQuery(Request $request): array
    {
        $policy = $this->policy->current(AddonKey::News);
        abort_unless($policy['enabled'] && $policy['deployment_available'], 404);
        $actor = $this->admission->actor($request);
        $actor->refresh()->unsetRelations();
        $state = $this->portal->state($request);
        abort_unless(in_array($state, ['authenticated', 'team_workspace'], true), 403);
        $team = TeamWorkspaceAccess::scopedRequest($request) ? (string) $request->route('team') : null;
        $global = $this->eligibility->globalReader($actor);
        $teamAllowed = false;
        $teamContext = null;
        if ($team !== null) {
            abort_unless($this->installation->verifyMarker() === TeamsMode::TeamWorkspace, 404);
            // AdmissionAccess has already required the current active eligible workspace.
            $teamAllowed = $this->eligibility->teamReader($actor, $team);
            $teamName = DB::table('teams')->useWritePdo()->where('id', $team)->where('active', true)->value('name');
            abort_unless(is_string($teamName), 404);
            $teamContext = ['id' => $team, 'name' => mb_substr($teamName, 0, 120)];
        } else {
            abort_unless($state === 'authenticated', 403);
        }
        abort_unless($global || $teamAllowed, 404);

        $time = now();
        $query = DB::table('portal_announcements as announcement')->useWritePdo()
            ->leftJoin('users as author', 'author.id', '=', 'announcement.created_by')
            ->leftJoin('portal_news_notice_sources as owned_source', function ($join) use ($actor): void {
                $join->on('owned_source.announcement_id', '=', 'announcement.id')->on('owned_source.publish_generation', '=', 'announcement.publish_generation')
                    ->where('owned_source.user_id', $actor->getKey());
            })->leftJoin('account_notices as owned_notice', function ($join) use ($actor): void {
                $join->on('owned_notice.id', '=', 'owned_source.notice_id')->where('owned_notice.user_id', $actor->getKey())
                    ->where('owned_notice.type', AccountNoticeType::NewsPublished->value);
            })->select('announcement.*', 'author.name as author_label', 'owned_notice.id as owned_notice_id', 'owned_notice.read_at as owned_read_at')
            ->where('announcement.status', NewsStatus::Published->value)
            ->where('announcement.publish_generation', 1)
            ->whereNotNull('announcement.published_revision')
            ->where('announcement.published_at', '<=', $time)
            ->where('announcement.expires_at', '>', $time)
            ->where(function (Builder $scope) use ($global, $teamAllowed, $team): void {
                if ($global) {
                    $scope->where('announcement.scope_kind', NewsScope::Global->value);
                }
                if ($teamAllowed && $team !== null) {
                    $scope->orWhere(function (Builder $targets) use ($team): void {
                        $targets->where('announcement.scope_kind', NewsScope::Teams->value)
                            ->whereExists(fn (Builder $target) => $target->selectRaw('1')->from('portal_announcement_teams as audience')
                                ->whereColumn('audience.announcement_id', 'announcement.id')->where('audience.team_id', $team));
                    });
                }
            });

        return [$query, ['version' => $policy['policy_version'], 'actor' => (int) $actor->getKey(), 'global' => $global, 'team_allowed' => $teamAllowed, 'team' => $teamContext]];
    }

    /**
     * @param  array{version:int,actor:int,global:bool,team_allowed:bool,team:?array{id:string,name:string}}  $before
     * @param  list<string>  $ids
     */
    private function assertCurrent(Request $request, array $before, array $ids): void
    {
        [$visible, $after] = $this->authorizedQuery($request);
        abort_unless($before === $after, 409, 'News access changed. Reload current content.');
        abort_unless($ids === [] || $visible->whereIn('announcement.id', $ids)->count() === count($ids), 409, 'News content changed. Reload current content.');
    }

    /** @param array{id:string,name:string}|null $currentTeam @return array<string,mixed> */
    private function projection(stdClass $row, ?array $currentTeam): array
    {
        $label = is_string($row->author_label) ? trim(preg_replace('/[\p{Cc}]/u', '', $row->author_label) ?? '') : '';
        $scope = ['kind' => 'global'];
        if ($row->scope_kind === NewsScope::Teams->value) {
            abort_unless($currentTeam !== null, 404);
            $scope = ['kind' => 'team', 'teamId' => $currentTeam['id'], 'label' => $currentTeam['name']];
        }
        $pinned = match ($row->pinned) {
            true, 1, '1', 't' => true,
            false, 0, '0', 'f' => false,
            default => abort(503, 'Announcement is unavailable.'),
        };

        return [
            'id' => (string) $row->id, 'title' => $row->title,
            'excerpt' => mb_substr($row->body_markdown, 0, 240), 'scope' => $scope,
            'pinned' => $pinned, 'published_at' => Carbon::parse($row->published_at, 'UTC')->utc()->toIso8601String(),
            'updated_at' => Carbon::parse($row->updated_at, 'UTC')->utc()->toIso8601String(),
            'expires_at' => Carbon::parse($row->expires_at, 'UTC')->utc()->toIso8601String(),
            'actorLabel' => $label === '' ? null : mb_substr($label, 0, 120),
            'canDetail' => true, 'unread' => $row->owned_notice_id !== null && $row->owned_read_at === null,
        ];
    }
}
