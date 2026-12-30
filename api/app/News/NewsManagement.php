<?php

namespace App\News;

use App\Access\AccessMutationLock;
use App\Access\AdmissionAccess;
use App\Auth\PortalSession;
use App\Inbox\Push\PushConfiguration;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\NewsSettings;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final class NewsManagement
{
    public function __construct(
        private readonly AddonPolicy $policy,
        private readonly AdmissionAccess $admission,
        private readonly PortalSession $portal,
        private readonly InstallationProfile $installation,
        private readonly NewsCurrentEligibility $eligibility,
        private readonly NewsRuntimeWriteGate $gate,
        private readonly NewsWriter $writer,
    ) {}

    /** @return array<string,mixed> */
    public function listing(Request $request, array $filters): array
    {
        [$query, $context, $grants, $version] = $this->query($request);
        $search = $filters['search'] ?? '';
        if ($search !== '') {
            $query->whereRaw("LOWER(announcement.title) LIKE ? ESCAPE '!'", ['%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%']);
        }
        $status = $filters['status'] ?? 'all';
        if ($status === 'published') {
            $query->where('announcement.status', 'published')->where('announcement.expires_at', '>', now());
        } elseif ($status === 'expired') {
            $query->where('announcement.status', 'published')->where('announcement.expires_at', '<=', now());
        } elseif ($status !== 'all') {
            $query->where('announcement.status', $status);
        }
        $audience = $filters['audience'] ?? 'all';
        if ($audience !== 'all') {
            $query->where('announcement.scope_kind', $audience);
        }
        $page = (int) ($filters['page'] ?? 1);
        $limit = (int) ($filters['page_size'] ?? 20);
        abort_unless($page >= 1 && $page <= 1000 && $limit >= 1 && $limit <= 50, 422);
        $total = (clone $query)->count();
        $rows = $query->orderByDesc('announcement.updated_at')->orderBy('announcement.id')->forPage($page, $limit)->get();
        $data = $rows->map(fn (stdClass $row): array => $this->row($context, $grants, $row))->all();
        $this->assertCurrent($request, $context, $grants, $version);

        return ['data' => $data, 'page' => $page, 'page_size' => $limit, 'total' => $total, 'policy_version' => $version];
    }

    /** @return array<string,mixed> */
    public function detail(Request $request, string $id): array
    {
        [$query, $context, $grants, $version] = $this->query($request);
        $row = $query->where('announcement.id', $id)->first();
        abort_unless($row !== null, 404);
        $detail = [...$this->row($context, $grants, $row), 'body_markdown' => $row->body_markdown, 'team_ids' => $this->teamIds($context->mode, $id), 'pinned' => (bool) $row->pinned];
        $this->assertCurrent($request, $context, $grants, $version);

        return $detail;
    }

    /** Aggregate-only retained generation; no account, device or payload projection. */
    public function delivery(Request $request, string $id): array
    {
        [$query, $context, $grants, $version] = $this->query($request);
        $row = $query->where('announcement.id', $id)->first();
        abort_unless($row !== null && $this->row($context, $grants, $row)['capabilities']['canViewDelivery'], 404);
        $states = DB::table('portal_announcement_recipients')->useWritePdo()->where('announcement_id', $id)->where('publish_generation', 1)
            ->selectRaw("CASE WHEN push_state IN ('pending', 'queued', 'processing') AND (push_updated_at IS NULL OR push_updated_at <= ?) THEN 'unknown' ELSE push_state END AS bucket, COUNT(*) AS total", [now()->subMinutes(6)])
            ->groupByRaw('1')->pluck('total', 'bucket');
        $eligible = (int) $row->publish_eligible_count;
        $retained = (int) $states->sum();
        $this->assertCurrent($request, $context, $grants, $version);

        return ['eligible' => $eligible, 'inboxCreated' => (int) $row->publish_inbox_count,
            'accepted' => (int) ($states['accepted'] ?? 0), 'failed' => (int) ($states['failed'] ?? 0), 'skipped' => (int) ($states['skipped'] ?? 0),
            'unknown' => (int) ($states['unknown'] ?? 0) + max(0, $eligible - $retained), 'queued' => (int) ($states['queued'] ?? 0),
            'pending' => (int) ($states['pending'] ?? 0) + (int) ($states['processing'] ?? 0)];
    }

    /** @return array<string,mixed> */
    public function options(Request $request, string $search = '', int $page = 1, array $selected = []): array
    {
        [, $context, $grants, $version] = $this->query($request);
        $rows = [];
        $chosen = [];
        $hasMore = false;
        if ($context->mode === TeamsMode::TeamWorkspace) {
            $query = DB::table('teams')->useWritePdo()->where('active', true);
            if ($context->ownTeamId !== null) {
                $query->where('id', $context->ownTeamId);
            }
            $projection = fn ($team): array => ['id' => (string) $team->id, 'name' => $team->name, 'active' => true];
            $chosen = (clone $query)->whereIn('id', $selected)->orderBy('id')->get(['id', 'name', 'active'])->map($projection)->all();
            if ($search !== '') {
                $query->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", ['%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%']);
            }
            $rows = $query->orderByRaw('LOWER(name)')->orderBy('id')->offset(($page - 1) * 50)->limit(51)->get(['id', 'name', 'active'])->map($projection)->all();
            $hasMore = count($rows) > 50;
            $rows = array_slice($rows, 0, 50);
        }
        $defaultExpiry = app(RuntimeSettings::class)->read(NewsSettings::class)->default_expiry_days;
        $this->assertCurrent($request, $context, $grants, $version);

        return ['data' => $rows, 'selected' => $chosen, 'page' => $page, 'has_more' => $hasMore, 'teams_enabled' => $context->mode === TeamsMode::TeamWorkspace, 'own_team_id' => $context->ownTeamId,
            'policy_version' => $version, 'default_expiry_days' => $defaultExpiry,
            'can_create' => true, 'can_publish' => in_array(($context->ownTeamId === null ? 'announcements.' : 'team.announcements.').'publish', $grants, true)];
    }

    /** @return array<string,mixed> */
    public function review(Request $request, string $id, NewsMutation $action, int $revision, int $policyVersion): array
    {
        abort_unless($action !== NewsMutation::Manage, 422);
        $review = DB::transaction(function () use ($request, $id, $action, $revision, $policyVersion): array {
            AccessMutationLock::acquire();
            $context = $this->gate->reviewContext($request, $action, $policyVersion);
            [$query, , $grants] = $this->query($request);
            $row = $query->where('announcement.id', $id)->lockForUpdate()->first();
            abort_unless($row !== null, 404);
            abort_unless((int) $row->revision === $revision, 409, 'Announcement changed. Reload before continuing.');
            $projection = $this->row($context, $grants, $row);
            abort_unless($action === NewsMutation::Publish ? $projection['capabilities']['canPublish'] : $projection['capabilities']['canArchive'], 409);
            $draft = new NewsDraft($row->title, $row->body_markdown, NewsScope::from($row->scope_kind), $this->teamIds($context->mode, $id), (int) $row->expiry_days, (bool) $row->pinned);
            if ($action === NewsMutation::Publish) {
                $active = $context->mode === TeamsMode::TeamWorkspace && $draft->scope === NewsScope::Teams
                    ? DB::table('teams')->useWritePdo()->whereIn('id', $draft->teamIds)->where('active', true)->orderBy('id')->lockForUpdate()->pluck('id')->all()
                    : [];
                try {
                    $draft->assertAudience($context->mode, $active, $context->ownTeamId);
                } catch (\InvalidArgumentException) {
                    abort(409, 'Announcement audience is unavailable.');
                }
            }
            $this->gate->assertScope($context, $draft, $action);
            $count = $action === NewsMutation::Publish
                ? NewsRecipientSelection::query($context, $draft, $this->gate->recipientUserIds($context, $draft))->count()
                : null;
            $token = Str::random(64);
            $request->session()->forget('auth.password_confirmed_at');
            $request->session()->put('portal.news_review', [
                'hash' => hash('sha256', $token), 'actor' => (int) $context->actor->getKey(), 'team' => $context->ownTeamId,
                'id' => $id, 'action' => $action->value, 'revision' => $revision, 'policy_version' => $policyVersion, 'at' => now()->timestamp,
            ]);

            return ['token' => $token, 'id' => $id, 'revision' => $revision, 'policy_version' => $policyVersion, 'publish_generation' => (int) $row->publish_generation,
                'title' => $row->title, 'audienceLabel' => $projection['audienceLabel'], 'eligibleAccounts' => $count,
                'expiresAt' => $action === NewsMutation::Publish ? now()->utc()->addDays($draft->expiryDays)->toIso8601String() : $projection['expires_at'],
                'delivery' => ['push' => app(RuntimeSettings::class)->read(NewsSettings::class)->push_enabled && app(PushConfiguration::class)->credentials() !== null ? 'available' : 'unavailable', 'email' => 'off']];
        });

        return $review;
    }

    /** @return array<string,mixed> */
    public function commit(Request $request, string $id, NewsMutation $action, int $revision, int $policyVersion, string $token): array
    {
        abort_unless($action !== NewsMutation::Manage, 422);
        $actor = $this->admission->actor($request, manager: true);
        $team = TeamWorkspaceAccess::scopedRequest($request) ? (string) $request->route('team') : null;
        $review = $request->session()->get('portal.news_review');
        $time = now()->timestamp;
        abort_unless(is_array($review) && is_string($review['hash'] ?? null) && hash_equals($review['hash'], hash('sha256', $token))
            && ($review['actor'] ?? null) === (int) $actor->getKey() && ($review['team'] ?? null) === $team
            && ($review['id'] ?? null) === $id && ($review['action'] ?? null) === $action->value
            && ($review['revision'] ?? null) === $revision && ($review['policy_version'] ?? null) === $policyVersion
            && is_int($review['at'] ?? null) && $review['at'] <= $time && $time - $review['at'] < 300, 409, 'Review the announcement again.');
        $this->admission->freshProof($request);
        abort_unless((int) $request->session()->get('auth.password_confirmed_at') >= $review['at'], 423);
        $result = $action === NewsMutation::Publish
            ? $this->writer->publish($request, $id, $revision, $policyVersion)
            : $this->writer->archive($request, $id, $revision, $policyVersion);
        $request->session()->forget(['portal.news_review', 'auth.password_confirmed_at']);

        return $result;
    }

    /** @return array{Builder,NewsWriteContext,list<string>,int} */
    private function query(Request $request): array
    {
        $policy = $this->policy->current(AddonKey::News);
        abort_unless($policy['enabled'] && $policy['deployment_available'], 404);
        $actor = $this->admission->actor($request, manager: true);
        $actor->refresh()->unsetRelations();
        $team = TeamWorkspaceAccess::scopedRequest($request) ? (string) $request->route('team') : null;
        $mode = $this->installation->verifyMarker();
        $query = DB::table('portal_announcements as announcement')->useWritePdo();
        if ($team !== null) {
            abort_unless($mode === TeamsMode::TeamWorkspace, 404);
            $grants = $this->eligibility->teamActorPermissions($actor, $team, adminRequired: true);
            abort_unless(array_diff(['team.announcements.view', 'team.announcements.manage'], $grants) === [], 403);
            $query->where('announcement.scope_kind', 'teams')->whereExists(fn (Builder $target) => $target->selectRaw('1')->from('portal_announcement_teams as own')->whereColumn('own.announcement_id', 'announcement.id')->where('own.team_id', $team))
                ->whereNotExists(fn (Builder $target) => $target->selectRaw('1')->from('portal_announcement_teams as foreign')->whereColumn('foreign.announcement_id', 'announcement.id')->where('foreign.team_id', '<>', $team));
        } else {
            $grants = $this->portal->grantedCapabilities($actor);
            abort_unless(array_diff([PortalSession::ENTRY_PERMISSION, 'announcements.view', 'announcements.manage'], $grants) === [], 403);
        }

        return [$query, new NewsWriteContext($actor, $mode, $team), $grants, $policy['policy_version']];
    }

    /** @param list<string> $grants */
    private function assertCurrent(Request $request, NewsWriteContext $context, array $grants, int $version): void
    {
        [, $current, $currentGrants, $currentVersion] = $this->query($request);
        abort_unless($context->actor->getKey() === $current->actor->getKey() && $context->ownTeamId === $current->ownTeamId && $grants === $currentGrants && $version === $currentVersion, 409, 'Announcement access changed. Reload current settings.');
    }

    /** @return list<string> */
    private function teamIds(TeamsMode $mode, string $id): array
    {
        return $mode === TeamsMode::TeamWorkspace
            ? DB::table('portal_announcement_teams')->useWritePdo()->where('announcement_id', $id)->orderBy('team_id')->pluck('team_id')->all()
            : [];
    }

    /** @param list<string> $grants @return array<string,mixed> */
    private function row(NewsWriteContext $context, array $grants, stdClass $row): array
    {
        $status = $row->status === 'published' && Carbon::parse($row->expires_at, 'UTC')->lte(now()) ? 'expired' : $row->status;
        $prefix = $context->ownTeamId === null ? 'announcements.' : 'team.announcements.';
        $labels = $context->mode === TeamsMode::TeamWorkspace && $row->scope_kind === 'teams'
            ? DB::table('teams')->useWritePdo()->whereIn('id', $this->teamIds($context->mode, $row->id))->orderByRaw('LOWER(name)')->pluck('name')->all()
            : ['Global'];
        $date = fn ($value): ?string => $value === null ? null : Carbon::parse($value, 'UTC')->utc()->toIso8601String();

        return ['id' => (string) $row->id, 'title' => $row->title, 'status' => $status, 'scope_kind' => $row->scope_kind, 'audienceLabel' => implode(', ', $labels),
            'updated_at' => $date($row->updated_at), 'published_at' => $date($row->published_at), 'archived_at' => $date($row->archived_at), 'revision' => (int) $row->revision,
            'publish_generation' => (int) $row->publish_generation, 'expiry_days' => (int) $row->expiry_days, 'expires_at' => $date($row->expires_at),
            'updatedAfterPublish' => $row->published_revision !== null && (int) $row->revision > (int) $row->published_revision,
            'capabilities' => ['canDetail' => true, 'canEdit' => in_array($status, ['draft', 'published'], true), 'canPublish' => $status === 'draft' && in_array($prefix.'publish', $grants, true),
                'canArchive' => in_array($status, ['published', 'expired'], true) && in_array($prefix.'archive', $grants, true), 'canViewDelivery' => (int) $row->publish_generation === 1 && in_array($prefix.'delivery.view', $grants, true)]];
    }
}
