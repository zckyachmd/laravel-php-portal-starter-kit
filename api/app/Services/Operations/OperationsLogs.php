<?php

namespace App\Services\Operations;

use App\Access\PermissionCatalog;
use App\Access\RuntimePermissionCatalog;
use App\Auth\PortalSession;
use App\Models\Team;
use App\Models\User;
use App\Services\Settings\RuntimeSettings;
use App\Settings\OperationsSettings;
use App\Teams\TeamAccess;
use App\Teams\TeamIcon;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;
use stdClass;

final class OperationsLogs
{
    public const AUDIT_DAYS = 365;

    public const ACTIVITY_DAYS = 90;

    public function __construct(private readonly OperationsAccess $access) {}

    /** @return array<string,mixed> */
    public function listing(User $actor, string $projection, ?string $workspace, array $filters, bool $consoleTeam = false): array
    {
        abort_unless($this->access->can($actor, $projection, $workspace, consoleTeam: $consoleTeam), 403);
        $query = $this->filtered($actor, $projection, $workspace, $filters, $consoleTeam);
        $perPage = (int) ($filters['per_page'] ?? 20);
        $total = $query->getCountForPagination();
        $page = $query->paginate($perPage, page: min((int) ($filters['page'] ?? 1), max(1, (int) ceil($total / $perPage))), total: $total);

        $detailByScope = [];

        return [
            'data' => array_map(function (stdClass $row) use ($actor, $projection, $workspace, $consoleTeam, &$detailByScope): array {
                $key = $row->scope_id ?? 'app';
                $canDetail = $detailByScope[$key] ??= $this->access->canEventDetail($actor, $projection, $workspace, $row->scope_id, $consoleTeam);

                return [...$this->present($row, $projection), 'can_detail' => $canDetail];
            }, $page->items()),
            'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $total,
            'can_export' => ! isset($filters['changed_key']) && $this->access->can($actor, $projection, $workspace, export: true, consoleTeam: $consoleTeam) && app(OperationsExports::class)->available(),
            'summary' => $workspace === null ? $this->summary($actor, $projection, $filters) : null,
            'filters' => ['modules' => OperationEvents::modules(), 'actions' => OperationEvents::actions($projection),
                'outcomes' => array_map(fn (string $key) => ['key' => $key, 'label' => ucfirst($key)], ['succeeded', 'failed', 'queued', 'cancelled']),
                'scopes' => $this->access->scopes($actor, $workspace, $projection)],
        ];
    }

    /** Aggregate the same authorized filtered event projection before pagination, neutralizing only its own facet.
     *
     * @return array{total:int,outcomes:?array{succeeded:int,failed:int,queued:int,cancelled:int},scopes:?array{app:int,team:int}}
     */
    private function summary(User $actor, string $projection, array $filters): array
    {
        if ($projection === 'activity') {
            $counts = $this->filtered($actor, $projection, null, [...$filters, 'outcome' => 'all'])
                ->reorder()->selectRaw('outcome, COUNT(*) AS aggregate')->groupBy('outcome')->pluck('aggregate', 'outcome');
            $outcomes = [
                'succeeded' => (int) ($counts['succeeded'] ?? 0), 'failed' => (int) ($counts['failed'] ?? 0),
                'queued' => (int) ($counts['queued'] ?? 0), 'cancelled' => (int) ($counts['cancelled'] ?? 0),
            ];

            return ['total' => array_sum($outcomes), 'outcomes' => $outcomes, 'scopes' => null];
        }
        $facet = "CASE WHEN scope_id IS NULL THEN 'app' ELSE 'team' END";
        $counts = $this->filtered($actor, $projection, null, isset($filters['changed_key']) ? $filters : [...$filters, 'scope' => 'all'])
            ->reorder()->selectRaw($facet.' AS facet, COUNT(*) AS aggregate')->groupByRaw($facet)->pluck('aggregate', 'facet');
        $scopes = ['app' => (int) ($counts['app'] ?? 0), 'team' => (int) ($counts['team'] ?? 0)];

        return ['total' => array_sum($scopes), 'outcomes' => null, 'scopes' => $scopes];
    }

    public static function visibilityDays(string $projection): int
    {
        $policy = app(RuntimeSettings::class)->read(OperationsSettings::class);

        return $projection === 'audit' ? $policy->audit_visibility_days : $policy->activity_visibility_days;
    }

    public function filtered(User $actor, string $projection, ?string $workspace, array $filters, bool $consoleTeam = false): Builder
    {
        $scope = $this->access->scope($actor, $workspace, $filters['scope'] ?? 'all', $projection);
        $range = $this->access->range($actor, $filters, self::visibilityDays($projection));
        $changedKey = $filters['changed_key'] ?? null;
        if ($changedKey !== null) {
            abort_unless($projection === 'audit' && in_array($changedKey, OperationsLogSearch::keys(), true), 422);
            // A change key is detail evidence. Every possible row in the resolved
            // scope must be visible as detail, including counters.
            abort_unless($workspace !== null
                ? $this->access->canDetail($actor, $projection, $workspace, $consoleTeam)
                : $this->access->canEventDetail($actor, $projection, null, $scope === 'app' ? null : 'team'), 403);
            if (CarbonImmutable::parse($range['from'])->diffInDays(CarbonImmutable::parse($range['to'])) >= 31) {
                throw ValidationException::withMessages(['changed_key' => ['Choose at most 31 days when searching changed fields.']]);
            }
        }
        $query = $this->query($projection, $scope, $range['start'], $range['end'], $filters['outcome'] ?? 'all', changedKey: $changedKey);
        foreach (['actor_kind', 'target_type', 'event_ref'] as $filter) {
            if (isset($filters[$filter])) {
                $query->where($filter === 'event_ref' ? 'id' : $filter, $filters[$filter]);
            }
        }
        foreach (['module', 'action'] as $filter) {
            if (($filters[$filter] ?? 'all') !== 'all') {
                $query->where($filter, $filters[$filter]);
            }
        }
        if (trim($filters['search'] ?? '') !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower(trim($filters['search']))).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(actor_label) LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("LOWER(target_label) LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("LOWER(action_label) LIKE ? ESCAPE '!'", [$pattern]));
        }
        $direction = ($filters['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';

        return $query->orderBy('event_time', $direction)->orderBy('id', $direction);
    }

    /** @return array<string,mixed> */
    public function detail(User $actor, string $projection, ?string $workspace, string $id, bool $consoleTeam = false): array
    {
        abort_unless($this->access->canDetail($actor, $projection, $workspace, $consoleTeam), 403);
        $days = self::visibilityDays($projection);
        $scope = $this->access->scope($actor, $workspace, 'all', $projection);
        $row = $this->query($projection, $scope, CarbonImmutable::now()->subDays($days), CarbonImmutable::now()->addSecond(), 'all', detail: true)->where('id', $id)->first();
        abort_unless($row !== null, 404);
        abort_unless($this->access->canEventDetail($actor, $projection, $workspace, $row->scope_id, $consoleTeam), 403);
        $audit = $projection === 'audit';
        $changes = $audit ? $this->changes($row) : [];

        return [...$this->present($row, $projection), 'can_detail' => true, 'changes' => $changes,
            'references' => $audit ? ['event_id' => $row->id, 'version' => $row->version === null ? null : (int) $row->version] : null,
            'details_available' => $audit && $changes !== [],
            ...$this->destinations($actor, $workspace, $row, $consoleTeam),
        ];
    }

    private function query(string $projection, string $scope, CarbonImmutable $start, CarbonImmutable $end, string $outcome, bool $detail = false, ?string $changedKey = null): Builder
    {
        $queries = [];
        $add = function (Builder $query, string $source, string $code, string $module, string $targetType, string $targetLabel, string $scopeId = 'NULL', string $scopeLabel = "'Application'", string $version = 'NULL', bool $actor = true, string $targetUserId = 'NULL', string $targetTeamId = 'NULL') use (&$queries, $projection, $scope, $start, $end, $outcome, $detail, $changedKey): void {
            if ($changedKey !== null) {
                OperationsLogSearch::changed($query, $source, $changedKey);
            }
            $codes = OperationEvents::codes($source, $projection);
            if ($outcome !== 'all') {
                $codes = array_values(array_filter($codes, fn (string $key): bool => OperationEvents::EVENTS[$source][$key][1] === $outcome));
            }
            if ($actor) {
                $query->leftJoin('users as actor', 'actor.id', '=', 'e.actor_user_id');
            }
            $actorKind = $actor ? "CASE WHEN e.actor_user_id IS NULL THEN 'system' ELSE 'account' END" : "'system'";
            $actorLabel = $actor ? "CASE WHEN e.actor_user_id IS NULL THEN 'System' ELSE COALESCE(actor.name, 'Account') END" : "'System'";
            $labels = [];
            $outcomes = [];
            $bindings = [];
            foreach ($codes as $key) {
                $labels[] = 'WHEN ? THEN ?';
                $bindings[] = $key;
                $bindings[] = OperationEvents::EVENTS[$source][$key][0];
            }
            foreach ($codes as $key) {
                $outcomes[] = 'WHEN ? THEN ?';
                $bindings[] = $key;
                $bindings[] = OperationEvents::EVENTS[$source][$key][1];
            }
            if ($codes === []) {
                // Keep a typed, empty union branch to preserve the result schema.
                $labelSql = "''";
                $outcomeSql = "''";
                $query->whereRaw('1 = 0');
            } else {
                $labelSql = "CASE $code ".implode(' ', $labels)." ELSE '' END";
                $outcomeSql = "CASE $code ".implode(' ', $outcomes)." ELSE '' END";
                $query->whereIn(DB::raw($code), $codes);
            }
            $query->where('e.created_at', '>=', $start)->where('e.created_at', '<', $end);
            if ($scope === 'app') {
                $query->whereRaw("$scopeId IS NULL");
            } elseif ($scope === 'team') {
                $query->whereRaw("$scopeId IS NOT NULL");
            } elseif ($scope !== 'all') {
                $query->whereRaw("CAST($scopeId AS TEXT) = ?", [$scope]);
            }
            $query->selectRaw("'$source' || ':' || CAST(e.id AS TEXT) AS id, '$source' AS source, CAST(e.id AS TEXT) AS event_id, e.created_at AS event_time, $module AS module, '$source' || '.' || $code AS action, $labelSql AS action_label, $outcomeSql AS outcome, $targetType AS target_type, COALESCE($targetLabel, 'Unavailable target') AS target_label, $actorKind AS actor_kind, $actorLabel AS actor_label, CAST($scopeId AS TEXT) AS scope_id, $scopeLabel AS scope_label, CAST($version AS BIGINT) AS version", $bindings);
            if ($detail) {
                $actorId = $actor ? 'actor.id' : 'NULL';
                $query->selectRaw("CAST($actorId AS TEXT) AS linked_actor_id, CAST($targetUserId AS TEXT) AS linked_target_user_id, CAST($targetTeamId AS TEXT) AS linked_target_team_id");
            }
            $queries[] = $query;
        };
        if ($scope === 'all' || $scope === 'app') {
            $add(DB::table('app_role_events as e')->leftJoin('roles as target', 'target.id', '=', 'e.role_id'), 'role', 'e.event', "'roles'", "'role'", 'target.name', version: 'e.version');
            $add(DB::table('user_admin_events as e')->leftJoin('users as target', 'target.id', '=', 'e.target_user_id'), 'user', 'e.event', "'users'", "'account'", 'target.name', targetUserId: 'target.id');
            $add(DB::table('account_security_event_audit as e'), 'account', 'e.event', "'account'", "'account'", "'Own account'");
            $add(DB::table('portal_authentication_setting_changes as e')->whereNotExists(fn ($q) => $q->selectRaw('1')->from('portal_runtime_setting_changes as runtime')->where('runtime.domain', 'authentication')->whereColumn('runtime.version', 'e.version')), 'settings_auth', "'updated'", "'settings'", "'policy'", "'Authentication policy'", version: 'e.version');
            $add(DB::table('portal_access_setting_changes as e'), 'settings_access', "'updated'", "'settings'", "'policy'", "'Access policy'", version: 'e.version');
            $add(DB::table('portal_mfa_rule_changes as e')->whereNotExists(fn ($q) => $q->selectRaw('1')->from('portal_runtime_setting_changes as runtime')->where('runtime.domain', 'authentication')->whereColumn('runtime.version', 'e.version')), 'settings_mfa', "'updated'", "'settings'", "'policy'", "'MFA rules'", version: 'e.version');
            $add(DB::table('portal_runtime_setting_changes as e'), 'settings_runtime', "'updated'", "'settings'", "'policy'", "CASE WHEN e.domain = 'operations' THEN 'Operations policy' WHEN e.domain = 'announcements' THEN 'Announcement policy' WHEN e.domain = 'chat' THEN 'Chat policy' ELSE 'Authentication policy' END", version: 'e.version');
            $add(DB::table('portal_application_setting_changes as e'), 'settings_app', "'updated'", "'settings'", "'settings'", "'Application'", version: 'e.version');
            $add(DB::table('portal_navigation_changes as e'), 'navigation', "'updated'", "'modules'", "'navigation'", "'Navigation'", version: 'e.version');
            $add(DB::table('portal_navigation_catalog_changes as e'), 'catalog', "'updated'", "'modules'", "'navigation'", "'Navigation catalogue'", version: 'e.version', actor: false);
            $add(DB::table('user_directory_export_events as e'), 'directory_export', 'e.event', "'users'", "'export'", "CASE WHEN e.event = 'invitations.exported' THEN 'Invitation list' ELSE 'Users directory' END");
        }
        if ($scope !== 'app' && $this->access->teamsInstalled()) {
            $team = DB::table('team_events as e')->join('teams as scope_team', 'scope_team.id', '=', 'e.team_id')
                ->leftJoin('team_memberships as membership', function ($join): void {
                    $join->on('membership.team_id', '=', 'e.team_id')->on(DB::raw('CAST(membership.id AS TEXT)'), '=', 'e.target_id');
                })->leftJoin('users as member', 'member.id', '=', 'membership.user_id')
                ->leftJoin('team_roles as target_role', function ($join): void {
                    $join->on('target_role.team_id', '=', 'e.team_id')->on(DB::raw('CAST(target_role.id AS TEXT)'), '=', 'e.target_id');
                });
            $add($team, 'team', 'e.action', "'teams'", "CASE WHEN e.action LIKE 'member.%' OR e.action = 'join_code.redeemed' THEN 'member' WHEN e.action LIKE 'join_code.%' THEN 'join_code' WHEN e.action LIKE 'role.%' THEN 'role' ELSE 'team' END",
                "CASE WHEN e.action LIKE 'member.%' OR e.action = 'join_code.redeemed' THEN COALESCE(member.name, 'Member') WHEN e.action LIKE 'join_code.%' THEN 'Join code' WHEN e.action LIKE 'role.%' THEN COALESCE(target_role.name, 'Team role') ELSE scope_team.name END", 'e.team_id', 'scope_team.name', 'e.version', targetUserId: "CASE WHEN e.action LIKE 'member.%' OR e.action = 'join_code.redeemed' THEN member.id ELSE NULL END", targetTeamId: "CASE WHEN e.action LIKE 'team.%' AND e.target_id = CAST(scope_team.id AS TEXT) THEN scope_team.id ELSE NULL END");
        }
        if (Schema::hasTable('portal_news_events')) {
            $news = DB::table('portal_news_events as e');
            if ($this->access->teamsInstalled()) {
                $news->leftJoin('teams as news_scope', 'news_scope.id', '=', 'e.team_id')
                    ->where(fn (Builder $q) => $q->whereNull('e.team_id')->orWhereNotNull('news_scope.id'));
                $add($news, 'news', 'e.action', "'news'", "'announcement'", "'Announcement'", 'e.team_id', "COALESCE(news_scope.name, 'Application')", 'e.version');
            } else {
                $add($news->whereNull('e.team_id'), 'news', 'e.action', "'news'", "'announcement'", "'Announcement'", version: 'e.version');
            }
        }
        foreach (['invitation' => 'portal_invitations', 'request' => 'portal_access_requests'] as $source => $table) {
            $query = DB::table('portal_admission_events as e')->join($table.' as target', 'target.id', '=', 'e.resource_id')
                ->where('e.resource', $source === 'request' ? 'access_request' : 'invitation')
                ->leftJoin('users as recipient', 'recipient.id', '=', $source === 'request' ? 'target.user_id' : 'target.recipient_user_id');
            $scopeId = $this->access->teamsInstalled() ? 'target.team_id' : 'NULL';
            $scopeLabel = "'Application'";
            if ($this->access->teamsInstalled()) {
                $query->leftJoin('teams as scope_team', 'scope_team.id', '=', 'target.team_id')
                    ->where(fn (Builder $scope) => $scope->where(fn (Builder $app) => $app->where('target.scope', 'app')->whereNull('target.team_id'))
                        ->orWhere(fn (Builder $team) => $team->where('target.scope', 'team')->whereNotNull('target.team_id')->whereNotNull('scope_team.id')));
                $scopeLabel = "CASE WHEN target.team_id IS NULL THEN 'Application' ELSE scope_team.name END";
            } else {
                $query->where('target.scope', 'app');
            }
            $add($query, $source, 'e.action', "CASE WHEN target.scope = 'team' THEN 'teams' ELSE 'users' END", "'$source'", "COALESCE(recipient.name, 'Intended recipient')", $scopeId, $scopeLabel, 'e.version', targetUserId: 'recipient.id');
        }
        // Default access policy resolutions are application operational events.
        // Do not expose applicant identity or intended private team before membership.
        if ($scope === 'all' || $scope === 'app') {
            $add(DB::table('portal_admission_events as e')->where('e.resource', 'default_access'),
                'default_access', 'e.action', "'users'", "'policy'", "'Registration default access'", version: 'e.version', actor: false);
        }
        $export = DB::table('portal_operations_export_events as e');
        $exportScope = $this->access->teamsInstalled() ? 'e.team_id' : 'NULL';
        $exportLabel = "'Application'";
        if ($this->access->teamsInstalled()) {
            $export->leftJoin('teams as scope_team', 'scope_team.id', '=', 'e.team_id');
            $exportLabel = "COALESCE(scope_team.name, 'Application')";
        }
        $add($export, 'operations_export', 'e.action', "'logs'", "'export'", "'Operations export'", $exportScope, $exportLabel);
        $union = array_shift($queries);
        foreach ($queries as $branch) {
            $union->unionAll($branch);
        }

        return DB::query()->useWritePdo()->fromSub($union, 'events');
    }

    /** @return array{actor_destination:?array<string,string>,target_destination:?array<string,string>} */
    private function destinations(User $actor, ?string $workspace, stdClass $event, bool $consoleTeam = false): array
    {
        $scoped = $workspace !== null && ! $consoleTeam;
        $teamId = $event->scope_id;
        $team = $teamId !== null && $this->access->teamsInstalled()
            ? Team::query()->useWritePdo()->whereKey($teamId)->first() : null;
        $canViewMembers = $team !== null && app(TeamAccess::class)->capabilities($actor, $team, $scoped)['view_members'];
        $userDestination = function (?string $id) use ($actor, $teamId, $canViewMembers, $scoped): ?array {
            if ($id === null || preg_match('/\\A[1-9][0-9]{0,18}\\z/', $id) !== 1 || (string) (int) $id !== $id) {
                return null;
            }
            if ($teamId !== null) {
                // The event's exact team member inspector is the only account destination.
                if (! $canViewMembers) {
                    return null;
                }
                $membership = DB::table('team_memberships')->useWritePdo()->where('team_id', $teamId)->where('user_id', $id)->value('id');

                return is_string($membership) ? ['kind' => 'team_member', 'team_id' => $teamId, 'membership_id' => $membership, 'context' => $scoped ? 'workspace' : 'app'] : null;
            }
            if ($scoped || ! in_array('users.view', app(PortalSession::class)->grantedCapabilities($actor), true)) {
                return null;
            }

            return ['kind' => 'user', 'user_id' => $id];
        };
        $actorDestination = $userDestination($event->linked_actor_id);
        $targetDestination = $userDestination($event->linked_target_user_id);
        if ($team !== null && $event->linked_target_team_id === $teamId
            && app(TeamAccess::class)->capabilities($actor, $team, $scoped)['view']) {
            $targetDestination = ['kind' => 'team', 'team_id' => $teamId, 'context' => $scoped ? 'workspace' : 'app'];
        }

        return ['actor_destination' => $actorDestination, 'target_destination' => $targetDestination];
    }

    /** @return array<string,mixed> */
    public function present(stdClass $row, string $projection): array
    {
        return [
            'id' => $row->id, 'time' => CarbonImmutable::parse($row->event_time, 'UTC')->utc()->toIso8601String(),
            'module' => $row->module, 'action' => $row->action, 'action_label' => $row->action_label,
            'target' => ['type' => $row->target_type, 'label' => $this->label($row->target_label)],
            'actor' => ['kind' => $row->actor_kind, 'label' => $this->label($row->actor_label)],
            'scope' => ['kind' => $row->scope_id === null ? 'app' : 'team', 'id' => $row->scope_id, 'label' => $this->label($row->scope_label)],
            'outcome' => $projection === 'activity' ? $row->outcome : null,
        ];
    }

    private function label(string $value): string
    {
        return mb_substr(trim((string) preg_replace('/[\x00-\x1f\x7f]/u', ' ', $value)), 0, 160);
    }

    /** @return list<array{field:string,before:?string,after:?string}> */
    private function changes(stdClass $event): array
    {
        $fields = [];
        $append = function (string $field, ?string $before, ?string $after) use (&$fields): void {
            if ($before !== $after) {
                $fields[] = ['field' => $field, 'before' => $before, 'after' => $after];
            }
        };
        $id = $event->event_id;
        $decode = fn (mixed $json): array => is_string($json) && is_array($data = json_decode($json, true, 16)) ? $data : [];
        $boolean = fn (mixed $value): ?string => in_array($value, [true, 1, '1', 't'], true) ? 'Enabled' : (in_array($value, [false, 0, '0', 'f'], true) ? 'Disabled' : null);
        if ($event->source === 'role') {
            $row = DB::table('app_role_events')->useWritePdo()->where('id', $id)->first();
            if ($row !== null) {
                $before = $decode($row->previous);
                $after = $decode($row->current);
                // Never expose free-text description or raw snapshots. Display audited permission changes only from the registered catalogue.
                $append('Name changed', null, isset($before['name'], $after['name']) && $before['name'] !== $after['name'] ? 'Changed' : null);
                $append('Description changed', null, array_key_exists('description', $before) && array_key_exists('description', $after) && $before['description'] !== $after['description'] ? 'Changed' : null);
                $this->permissions($before['permissions'] ?? [], $after['permissions'] ?? [], array_keys(PermissionCatalog::global() + RuntimePermissionCatalog::global()), $append);
            }
        } elseif ($event->source === 'team') {
            $row = DB::table('team_events')->useWritePdo()->where('id', $id)->first();
            if ($row !== null) {
                $details = $decode($row->details);
                $this->permissions($details['previous_permissions'] ?? [], $details['permissions'] ?? [], array_keys(PermissionCatalog::team() + RuntimePermissionCatalog::team()), $append);
                if ($row->action === 'team.created') {
                    $append('Team icon', null, TeamIcon::normalize($details['icon'] ?? null));
                } elseif ($row->action === 'team.updated' && is_array($details['before'] ?? null) && is_array($details['after'] ?? null)) {
                    $append('Team icon', TeamIcon::normalize($details['before']['icon'] ?? null), TeamIcon::normalize($details['after']['icon'] ?? null));
                }
                if (isset($details['team_admin'])) {
                    $append('Team administrator', null, $boolean($details['team_admin']));
                }
                if (is_array($details['role_ids'] ?? null)) {
                    $append('Assigned roles', is_array($details['previous_role_ids'] ?? null) ? (string) count($details['previous_role_ids']) : null, (string) count($details['role_ids']));
                }
                if (isset($details['before']['access_requests_open'], $details['after']['access_requests_open'])) {
                    $append('Access requests', $boolean($details['before']['access_requests_open']), $boolean($details['after']['access_requests_open']));
                }
            }
        } elseif (in_array($event->source, ['settings_auth', 'settings_access'], true)) {
            $auth = $event->source === 'settings_auth';
            $row = DB::table($auth ? 'portal_authentication_setting_changes' : 'portal_access_setting_changes')->useWritePdo()->where('id', $id)->first();
            if ($row !== null) {
                foreach ($auth ? ['force_mfa'] : ['registration_enabled', 'forgot_password_enabled', 'reset_email_enabled', 'invitation_enabled'] as $field) {
                    $append(ucfirst(str_replace('_', ' ', $field)), $boolean($row->{'previous_'.$field} ?? null), $boolean($row->{$field} ?? null));
                }
            }
        } elseif ($event->source === 'settings_mfa') {
            $row = DB::table('portal_mfa_rule_changes')->useWritePdo()->where('id', $id)->first();
            if ($row !== null) {
                $append('Configured rules', (string) count($decode($row->previous_rules)), (string) count($decode($row->rules)));
            }
        } elseif ($event->source === 'settings_app') {
            $row = DB::table('portal_application_setting_changes')->useWritePdo()->where('id', $id)->first();
            if ($row !== null) {
                $before = $decode($row->previous_values);
                $after = $decode($row->values);
                foreach (['locale_locked', 'timezone_locked', 'branding_upload_enabled', 'profile_cover_upload_enabled'] as $field) {
                    $append(ucfirst(str_replace('_', ' ', $field)), $boolean($before[$field] ?? null), $boolean($after[$field] ?? null));
                }
            }
        } elseif ($event->source === 'settings_runtime') {
            $row = DB::table('portal_runtime_setting_changes')->useWritePdo()->where('id', $id)->first();
            if ($row !== null) {
                $before = $decode($row->previous_values);
                $after = $decode($row->values);
                foreach (['force_mfa', 'passkeys_enabled', 'allow_username_sign_in', 'allow_username_edit', 'password_require_uppercase', 'password_require_lowercase', 'password_require_digit', 'password_require_symbol', 'analytics_enabled', 'exports_enabled', 'default_access_enabled', 'enabled', 'push_enabled'] as $field) {
                    $append(ucfirst(str_replace('_', ' ', $field)), $boolean($before[$field] ?? null), $boolean($after[$field] ?? null));
                }
                foreach (['password_expiry_days', 'password_min_length', 'username_min_length', 'username_max_length', 'rules_count', 'analytics_retention_days', 'activity_visibility_days', 'audit_visibility_days', 'export_expiry_hours', 'default_access_generation', 'default_access_role_count', 'default_expiry_days', 'archive_retention_days'] as $field) {
                    if (array_key_exists($field, $before) && array_key_exists($field, $after)) {
                        $append(ucfirst(str_replace('_', ' ', $field)), is_int($before[$field]) ? (string) $before[$field] : 'Off', is_int($after[$field]) ? (string) $after[$field] : 'Off');
                    }
                }
            }
        } elseif ($event->source === 'directory_export') {
            $count = DB::table('user_directory_export_events')->useWritePdo()->where('id', $id)->value('row_count');
            if (is_numeric($count)) {
                $append('Rows exported', null, (string) $count);
            }
        }

        return $fields;
    }

    private function permissions(mixed $before, mixed $after, array $keys, callable $append): void
    {
        if (! is_array($before) || ! is_array($after)) {
            return;
        }
        $previous = array_values(array_intersect($keys, array_filter($before, 'is_string')));
        $current = array_values(array_intersect($keys, array_filter($after, 'is_string')));
        $removed = array_values(array_diff($previous, $current));
        $added = array_values(array_diff($current, $previous));
        if ($added !== []) {
            $append('Permissions added', null, implode(', ', $added));
        }
        if ($removed !== []) {
            $append('Permissions removed', implode(', ', $removed), null);
        }
    }
}
