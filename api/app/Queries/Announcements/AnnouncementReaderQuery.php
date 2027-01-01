<?php

namespace App\Queries\Announcements;

use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Announcements\AnnouncementStatus;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Enums\Notifications\AccountNoticeType;
use App\Services\Access\AdmissionAccess;
use App\Services\Announcements\AnnouncementCurrentEligibility;
use App\Services\Announcements\AnnouncementPin;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\Announcements\AnnouncementDraft;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Authorized current-scope projection only. No inbox, provider delivery or public route binding. */
final class AnnouncementReaderQuery
{
    public function __construct(
        private readonly AddonPolicy $policy,
        private readonly AdmissionAccess $admission,
        private readonly PortalSession $portal,
        private readonly InstallationProfile $installation,
        private readonly AnnouncementCurrentEligibility $eligibility,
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
        $rows = $query->orderByRaw("CASE WHEN announcement.pinned = TRUE AND (announcement.pinned_until IS NULL OR announcement.pinned_until > ?) THEN CASE WHEN announcement.scope_kind = 'global' THEN 0 ELSE 1 END ELSE 2 END ASC", [now()])->orderByDesc('announcement.published_at')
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
        return $this->listing($request, AnnouncementDraft::MAX_DASHBOARD_ITEMS);
    }

    /** @return array{Builder,array{version:int,actor:string,global:bool,team_allowed:bool,team:?array{id:string,name:string}}} */
    public function authorizedQuery(Request $request): array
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
        $query = DB::table('announcements as announcement')->useWritePdo()
            ->leftJoin('users as author', 'author.id', '=', 'announcement.created_by')
            ->leftJoin('announcement_notice_sources as owned_source', function ($join) use ($actor): void {
                $join->on('owned_source.announcement_id', '=', 'announcement.id')->on('owned_source.publish_generation', '=', 'announcement.publish_generation')
                    ->where('owned_source.user_id', $actor->getKey());
            })->leftJoin('account_notices as owned_notice', function ($join) use ($actor): void {
                $join->on('owned_notice.id', '=', 'owned_source.notice_id')->where('owned_notice.user_id', $actor->getKey())
                    ->where('owned_notice.type', AccountNoticeType::NewsPublished->value);
            })->select('announcement.*', 'author.name as author_label', 'owned_notice.id as owned_notice_id', 'owned_notice.read_at as owned_read_at')
            ->where('announcement.status', AnnouncementStatus::Published->value)
            ->where('announcement.publish_generation', 1)
            ->whereNotNull('announcement.published_revision')
            ->where('announcement.published_at', '<=', $time)
            ->where('announcement.expires_at', '>', $time)
            ->where(function (Builder $scope) use ($global, $teamAllowed, $team): void {
                if ($global) {
                    $scope->where('announcement.scope_kind', AnnouncementScope::Global->value);
                }
                if ($teamAllowed) {
                    $scope->orWhere(function (Builder $targets) use ($team): void {
                        $targets->where('announcement.scope_kind', AnnouncementScope::Teams->value)
                            ->whereExists(fn (Builder $target) => $target->selectRaw('1')->from('announcement_teams as audience')
                                ->whereColumn('audience.announcement_id', 'announcement.id')->where('audience.team_id', $team));
                    });
                }
            });

        return [AnnouncementReadReceiptsQuery::withCount($query), ['version' => $policy['policy_version'], 'actor' => (string) $actor->getKey(), 'global' => $global, 'team_allowed' => $teamAllowed, 'team' => $teamContext]];
    }

    /**
     * @param  array{version:int,actor:string,global:bool,team_allowed:bool,team:?array{id:string,name:string}}  $before
     * @param  list<string>  $ids
     */
    public function assertCurrent(Request $request, array $before, array $ids): void
    {
        [$visible, $after] = $this->authorizedQuery($request);
        abort_unless($before === $after, 409, 'Announcement access changed. Reload current content.');
        abort_unless($ids === [] || $visible->whereIn('announcement.id', $ids)->count() === count($ids), 409, 'Announcement content changed. Reload current content.');
    }

    /** @param array{id:string,name:string}|null $currentTeam @return array<string,mixed> */
    private function projection(stdClass $row, ?array $currentTeam): array
    {
        $label = is_string($row->author_label) ? trim(preg_replace('/[\p{Cc}]/u', '', $row->author_label) ?? '') : '';
        $scope = ['kind' => 'global'];
        if ($row->scope_kind === AnnouncementScope::Teams->value) {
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
            'pinned' => AnnouncementPin::active($pinned, $row->pinned_until, now()), 'pinned_until' => AnnouncementPin::output($row->pinned_until), 'published_at' => Carbon::parse($row->published_at, 'UTC')->utc()->toIso8601String(),
            'updated_at' => Carbon::parse($row->updated_at, 'UTC')->utc()->toIso8601String(),
            'expires_at' => Carbon::parse($row->expires_at, 'UTC')->utc()->toIso8601String(),
            'actorLabel' => $label === '' ? null : mb_substr($label, 0, 120),
            'publish_generation' => (int) $row->publish_generation, 'reader_count' => $row->reader_count === null ? null : (int) $row->reader_count,
            'canDetail' => true, 'unread' => $row->owned_notice_id !== null && $row->owned_read_at === null,
        ];
    }
}
