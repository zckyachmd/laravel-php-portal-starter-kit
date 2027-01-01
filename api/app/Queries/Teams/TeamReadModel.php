<?php

namespace App\Queries\Teams;

use App\Models\Team;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Realtime\Presence;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\TeamIcon;
use Illuminate\Database\Query\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class TeamReadModel
{
    public function __construct(private readonly TeamAccess $access, private readonly TeamMembershipService $memberships) {}

    /** @return array<string,mixed> */
    public function directory(string $search, string $status, string $sort, string $direction, int $page): array
    {
        $count = $this->eligibleMembers()->whereColumn('membership.team_id', 'teams.id');
        $query = DB::table('teams')->useWritePdo()->select('teams.*')
            ->selectSub((clone $count)->selectRaw('COUNT(*)'), 'member_count')
            ->selectSub($this->memberships->eligibleAdmins()->whereColumn('membership.team_id', 'teams.id')->selectRaw('COUNT(*)'), 'admin_count');
        if ($status !== 'all') {
            $query->where('active', $status === 'active');
        }
        if ($search !== '') {
            $pattern = $this->pattern($search);
            $query->where(function ($q) use ($pattern): void {
                $q->whereRaw("LOWER(teams.name) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(teams.description) LIKE ? ESCAPE '!'", [$pattern]);
            });
        }
        if ($sort === 'members' || $sort === 'effective_admins') {
            $query->orderByRaw('CASE WHEN teams.active THEN 0 ELSE 1 END')
                ->orderBy($sort === 'members' ? 'member_count' : 'admin_count', $direction);
        } elseif ($sort === 'created') {
            $query->orderByRaw('CASE WHEN teams.created_at IS NULL THEN 1 ELSE 0 END')->orderBy('teams.created_at', $direction);
        } else {
            $query->orderByRaw('LOWER(teams.name) '.($direction === 'desc' ? 'DESC' : 'ASC'));
        }
        $query->orderBy('teams.id');
        $result = $this->clampedPage($query, $page);

        return ['items' => array_map(fn ($row) => $this->summary($row, (int) $row->member_count, (int) $row->admin_count), $result->items()),
            'counts' => $this->directoryCounts(),
            'total' => $result->total(), 'page' => $result->currentPage(), 'per_page' => $result->perPage()];
    }

    /** @return array{total:int,active:int,archived:int} */
    public function directoryCounts(): array
    {
        $counts = DB::table('teams')->useWritePdo()->selectRaw('COUNT(*) AS total, SUM(CASE WHEN active THEN 1 ELSE 0 END) AS active')->first();
        abort_unless($counts !== null, 503);
        $total = (int) $counts->total;
        $active = (int) $counts->active;

        return ['total' => $total, 'active' => $active, 'archived' => $total - $active];
    }

    public function eligibleMembersForTeam(Team $team): Builder
    {
        return $this->eligibleMembers()->where('membership.team_id', $team->getKey());
    }

    /** @return array<string,mixed> */
    public function detail(User $actor, Team $team, bool $workspace = false): array
    {
        $caps = $this->access->capabilities($actor, $team, $workspace);
        abort_unless($caps['view'], 404);
        $count = $this->eligibleMembersForTeam($team)->count();

        return [...$this->summary($team, $count, $this->memberships->effectiveAdminCount($team)),
            'capabilities' => $caps];
    }

    /** @return array<string,mixed> */
    public function memberPage(Team $team, string $search, string $status, int $page, string $actorId, bool $resetAssistanceAllowed, ?string $roleId = null): array
    {
        $query = $this->memberQuery($team)
            ->addSelect('account.deactivated_at')
            ->selectRaw("CASE WHEN account.password IS NOT NULL AND TRIM(account.password) <> '' THEN 1 ELSE 0 END AS has_local_password");
        if ($status !== 'all') {
            $status === 'active' ? $query->where('membership.active', true) : $query->where('membership.active', false);
        }
        if ($search !== '') {
            $pattern = $this->pattern($search);
            $query->where(function ($q) use ($pattern): void {
                $q->whereRaw("LOWER(account.name) LIKE ? ESCAPE '!'", [$pattern])->orWhereRaw("LOWER(account.username) LIKE ? ESCAPE '!'", [$pattern]);
            });
        }
        if ($roleId !== null) {
            $query->whereExists(function ($role) use ($roleId): void {
                $role->selectRaw('1')
                    ->from('team_role_assignments as filter_assignment')
                    ->join('team_roles as filter_role', function ($join): void {
                        $join->on('filter_role.id', '=', 'filter_assignment.team_role_id')
                            ->on('filter_role.team_id', '=', 'filter_assignment.team_id');
                    })
                    ->whereColumn('filter_assignment.membership_id', 'membership.id')
                    ->whereColumn('filter_assignment.team_id', 'membership.team_id')
                    ->where('filter_assignment.team_role_id', $roleId)
                    ->where('filter_role.active', true);
            });
        }
        $result = $this->clampedPage($query->orderByRaw('LOWER(account.name)')->orderBy('membership.id'), $page);
        $rows = $result->items();
        $console = AppAdminInvariant::eligibleConsoleAccounts()->whereIn('users.id', array_column($rows, 'user_id'))->pluck('users.id')->map(fn ($id) => (string) $id)->all();
        $summaries = $this->memberSummaries($team, $rows);
        $items = array_map(fn ($row, array $summary) => [
            ...$summary,
            'console_access' => in_array((string) $row->user_id, $console, true),
            'can_reset_email' => $resetAssistanceAllowed && $team->active && (bool) $row->active && (string) $row->user_id !== $actorId
                && $row->deactivated_at === null && $row->email_verified_at !== null && (int) $row->has_local_password === 1,
        ], $rows, $summaries);

        return ['items' => $items, 'total' => $result->total(), 'page' => $result->currentPage(), 'per_page' => $result->perPage()];
    }

    /** @return array<string,mixed> */
    public function memberInspector(Team $team, string $membershipId): array
    {
        $row = $this->memberQuery($team)->where('membership.id', $membershipId)->first();
        abort_unless($row !== null, 404);

        return ['team_id' => (string) $team->getKey(), ...$this->memberSummaries($team, [$row])[0]];
    }

    private function memberQuery(Team $team): Builder
    {
        return DB::table('team_memberships as membership')->useWritePdo()
            ->join('users as account', 'account.id', '=', 'membership.user_id')
            ->where('membership.team_id', $team->getKey())
            ->select('membership.id', 'membership.user_id', 'membership.active', 'membership.team_admin',
                'membership.created_at', 'membership.updated_at', 'account.name', 'account.username', 'account.email_verified_at');
    }

    /** @param list<\stdClass> $rows @return list<array<string,mixed>> */
    private function memberSummaries(Team $team, array $rows): array
    {
        $ids = array_column($rows, 'id');
        $eligible = AppAdminInvariant::eligibleVerifiedAccounts()->whereIn('users.id', array_column($rows, 'user_id'))->pluck('users.id')->map(fn ($id) => (string) $id)->all();
        $effective = TeamWorkspaceAccess::activeMemberships()->where('membership.team_id', $team->getKey())->whereIn('membership.id', $ids)->pluck('membership.id')->all();
        $presence = $team->active ? app(Presence::class)->snapshots(array_values(array_map(fn ($row): string => (string) $row->user_id, array_filter($rows, fn ($row): bool => in_array($row->id, $effective, true))))) : [];
        $roles = DB::table('team_role_assignments as assignment')->useWritePdo()
            ->join('team_roles as role', function ($join): void {
                $join->on('role.id', '=', 'assignment.team_role_id')->on('role.team_id', '=', 'assignment.team_id');
            })->where('assignment.team_id', $team->getKey())->whereIn('assignment.membership_id', $ids)
            ->orderBy('role.name')->get(['assignment.membership_id', 'role.id', 'role.name', 'role.active'])->groupBy('membership_id');

        return array_map(fn ($row) => [
            'id' => (string) $row->id, 'user_id' => (string) $row->user_id, 'name' => $row->name, 'username' => $row->username,
            'email_verified' => $row->email_verified_at !== null,
            'presence' => $presence[(string) $row->user_id]['state'] ?? 'unknown',
            'presence_last_seen_at' => $presence[(string) $row->user_id]['last_seen_at'] ?? null,
            'active' => (bool) $row->active, 'team_admin' => (bool) $row->team_admin,
            'effective' => $team->active && in_array($row->id, $effective, true),
            'workspace_eligible' => in_array((string) $row->user_id, $eligible, true),
            'roles' => $roles->get($row->id, collect())->map(fn ($role) => ['id' => (string) $role->id, 'name' => $role->name, 'active' => (bool) $role->active])->values()->all(),
            'created_at' => $this->timestamp($row->created_at), 'updated_at' => $this->timestamp($row->updated_at),
        ], $rows);
    }

    /** @return array<string,mixed> */
    public function roles(?Team $team, int $page, string $search = '', string $status = 'all', string $direction = 'asc', ?string $roleId = null): array
    {
        $count = DB::table('team_role_assignments as assignment')->whereColumn('assignment.team_role_id', 'role.id')
            ->whereColumn('assignment.team_id', 'role.team_id')->join('team_memberships as membership', function ($join): void {
                $join->on('membership.team_id', '=', 'assignment.team_id')->on('membership.id', '=', 'assignment.membership_id');
            })->join('users as account', 'account.id', '=', 'membership.user_id')
            ->where('membership.active', true)->whereNull('account.deactivated_at')->whereNotNull('account.email_verified_at')->selectRaw('COUNT(*)');
        $query = DB::table('team_roles as role')->useWritePdo()
            ->join('teams as team', 'team.id', '=', 'role.team_id');
        if ($team !== null) {
            $query->where('role.team_id', $team->getKey());
        }
        if ($roleId !== null) {
            $query->where('role.id', $roleId);
        }
        if ($search !== '') {
            $pattern = $this->pattern($search);
            $query->where(fn ($q) => $q->whereRaw("LOWER(role.name) LIKE ? ESCAPE '!'", [$pattern])->orWhereRaw("LOWER(role.description) LIKE ? ESCAPE '!'", [$pattern]));
        }
        if ($status !== 'all') {
            $query->where('role.active', $status === 'active');
        }
        $total = $query->count();
        $result = $query->select('role.*', 'team.name as team_name', 'team.icon as team_icon', 'team.active as team_active', 'team.version as team_version')->selectSub($count, 'member_count')->orderByRaw('LOWER(role.name) '.($direction === 'desc' ? 'DESC' : 'ASC'))->orderBy('role.id')
            ->paginate(20, page: min($page, max(1, (int) ceil($total / 20))), total: $total);
        $ids = array_column($result->items(), 'id');
        $permissionQuery = DB::table('team_role_permissions')->useWritePdo()->whereIn('team_role_id', $ids);
        if ($team !== null) {
            $permissionQuery->where('team_id', $team->getKey());
        }
        $permissions = $permissionQuery->orderBy('permission_key')->get(['team_id', 'team_role_id', 'permission_key'])->groupBy(fn ($permission) => $permission->team_id.':'.$permission->team_role_id);
        $items = array_map(fn ($role) => [
            'id' => (string) $role->id, 'version' => (int) $role->version, 'name' => $role->name, 'description' => $role->description, 'active' => (bool) $role->active,
            'permissions' => $permissions->get($role->team_id.':'.$role->id, collect())->pluck('permission_key')->all(),
            'members' => $role->team_active && $role->active ? (int) $role->member_count : null,
            ...($team === null ? ['team_id' => (string) $role->team_id, 'team_name' => $role->team_name, 'team_icon' => TeamIcon::normalize($role->team_icon), 'team_active' => (bool) $role->team_active, 'team_version' => (int) $role->team_version] : []),
            'created_at' => $this->timestamp($role->created_at), 'updated_at' => $this->timestamp($role->updated_at),
        ], $result->items());

        return ['items' => $items, 'total' => $result->total(), 'page' => $result->currentPage(), 'per_page' => $result->perPage()];
    }

    /**
     * @param  array<string,mixed>  $result
     * @return array<string,mixed>
     */
    public function globalRoleReadResult(User $actor, array $result): array
    {
        $grantable = array_keys(array_filter(RuntimePermissionCatalog::team(), fn (array $entry, string $key): bool => $this->access->global($actor, $entry['delegate']) && RuntimePermissionCatalog::canDelegateTeam($actor, $key), ARRAY_FILTER_USE_BOTH));
        $result['items'] = array_map(fn ($role) => [
            ...$role,
            'can_manage' => $role['team_active'] && array_diff($role['permissions'], $grantable) === [],
        ], $result['items']);

        return $result;
    }

    /** @param array<string,mixed> $result
     * @return array<string,mixed>
     */
    public function roleReadResult(User $actor, Team $record, array $result, bool $workspace): array
    {
        $caps = $this->access->capabilities($actor, $record, $workspace);
        $grantKeys = [
            'can_assign' => $caps['manage_members'] ? $this->access->grantableRoleKeys($actor, $record, TeamAccess::MEMBERS, $workspace) : null,
            'can_invite' => $caps['manage_invitations'] ? $this->access->grantableRoleKeys($actor, $record, TeamAccess::INVITATIONS, $workspace) : null,
            'can_approve' => $caps['manage_requests'] ? $this->access->grantableRoleKeys($actor, $record, TeamAccess::REQUESTS, $workspace) : null,
        ];
        $result['items'] = array_map(function ($role) use ($grantKeys): array {
            foreach ($grantKeys as $key => $keys) {
                $role[$key] = $role['active'] && $keys !== null && array_diff($role['permissions'], $keys) === [];
            }

            return $role;
        }, $result['items']);
        if ($this->access->capabilities($actor, $record, $workspace)['manage_roles']) {
            $result['permission_catalog'] = array_map(fn ($key, $entry) => [
                'key' => $key, 'label_en' => $entry['label_en'], 'label_id' => $entry['label_id'],
                'requires' => $entry['requires'], 'grantable' => $this->access->global($actor, $entry['delegate']) && RuntimePermissionCatalog::canDelegateTeam($actor, $key),
            ], array_keys(RuntimePermissionCatalog::team()), array_values(RuntimePermissionCatalog::team()));
        } else {
            $result['permission_catalog'] = [];
        }

        return $result;
    }

    /** @param list<string>|null $grantKeys
     * @return array<string,mixed>
     */
    public function roleOptions(Team $team, string $search, int $page, ?array $grantKeys): array
    {
        $query = DB::table('team_roles')->useWritePdo()->where('team_id', $team->getKey())->where('active', true);
        if ($search !== '') {
            $query->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$this->pattern($search)]);
        }
        $total = $query->count();
        $result = $query->orderByRaw('LOWER(name)')->orderBy('id')->paginate(20, ['id', 'name'], page: min($page, max(1, (int) ceil($total / 20))), total: $total);
        $permissions = DB::table('team_role_permissions')->useWritePdo()->where('team_id', $team->getKey())->whereIn('team_role_id', array_column($result->items(), 'id'))
            ->get(['team_role_id', 'permission_key'])->groupBy('team_role_id');
        $items = array_map(fn ($role) => [
            'id' => (string) $role->id, 'name' => $role->name,
            'can_assign' => $grantKeys !== null && array_diff($permissions->get($role->id, collect())->pluck('permission_key')->all(), $grantKeys) === [],
        ], $result->items());

        return ['items' => $items, 'total' => $result->total(), 'page' => $result->currentPage(), 'per_page' => $result->perPage()];
    }

    /** @return array<string,mixed> */
    public function history(Team $team, bool $audit, int $page): array
    {
        $query = DB::table('activity_log')->useWritePdo()->where('log_name', 'team')->where('scope_team_id', $team->getKey())->select(['id', 'event as action', 'revision as version', 'created_at'])->orderByDesc('revision');
        $result = $query->paginate(20, page: $page);
        $items = array_map(fn ($row) => [
            'id' => (string) $row->id, 'action' => $row->action, 'version' => (int) $row->version, 'created_at' => $this->timestamp($row->created_at),

        ], $result->items());

        return ['items' => $items, 'total' => $result->total(), 'page' => $result->currentPage(), 'per_page' => $result->perPage()];
    }

    /** @return array<string,mixed> */
    public function candidates(?Team $team, string $search, int $page, bool $exact = false): array
    {
        $query = AppAdminInvariant::eligibleVerifiedAccounts();
        if ($team !== null) {
            $query->whereNotExists(fn ($q) => $q->selectRaw('1')->from('team_memberships')->where('team_id', $team->getKey())
                ->whereColumn('user_id', 'users.id')->where('active', true));
        }
        if ($exact) {
            $query->whereRaw('LOWER(username) = ?', [mb_strtolower($search)]);
        } elseif ($search !== '') {
            $pattern = $this->pattern($search);
            $query->where(fn ($q) => $q->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern])->orWhereRaw("LOWER(username) LIKE ? ESCAPE '!'", [$pattern]));
        }
        $result = $query->orderByRaw('LOWER(name)')->orderBy('id')->paginate(20, ['id', 'name', 'username'], page: $page);
        $eligibleAdmins = AppAdminInvariant::eligibleConsoleAccounts()->whereIn('users.id', array_column($result->items(), 'id'))->pluck('users.id')->map(fn ($id) => (string) $id)->all();

        return ['items' => array_map(fn ($row) => ['id' => (string) $row->id, 'name' => $row->name, 'username' => $row->username, 'console_access' => in_array((string) $row->id, $eligibleAdmins, true), 'workspace_eligible' => true], $result->items()),
            'total' => $result->total(), 'page' => $result->currentPage(), 'per_page' => $result->perPage()];
    }

    /** @return array<string,mixed> */
    private function summary(object $team, int $members, int $admins): array
    {
        return [
            'id' => (string) $team->id, 'name' => $team->name, 'description' => $team->description, 'icon' => TeamIcon::normalize($team->icon), 'active' => (bool) $team->active, 'access_requests_open' => (bool) $team->access_requests_open,
            'version' => (int) $team->version, 'members' => $team->active ? $members : null, 'effective_admins' => $team->active ? $admins : null,
            'created_at' => $this->timestamp($team->created_at), 'updated_at' => $this->timestamp($team->updated_at),
        ];
    }

    /** @return LengthAwarePaginator<int, \stdClass> */
    private function clampedPage(Builder $query, int $page): LengthAwarePaginator
    {
        $perPage = 20;
        $total = $query->getCountForPagination();
        $lastPage = max(1, (int) ceil($total / $perPage));

        return $query->paginate($perPage, page: min($page, $lastPage), total: $total);
    }

    private function eligibleMembers(): Builder
    {
        return DB::table('team_memberships as membership')->useWritePdo()
            ->join('users as account', 'account.id', '=', 'membership.user_id')->where('membership.active', true)
            ->whereNull('account.deactivated_at')->whereNotNull('account.email_verified_at');
    }

    private function pattern(string $search): string
    {
        return '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
    }

    private function timestamp(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse($value)->utc()->toIso8601String();
    }
}
