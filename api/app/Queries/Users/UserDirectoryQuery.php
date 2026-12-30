<?php

namespace App\Queries\Users;

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Realtime\Presence;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class UserDirectoryQuery
{
    public function __construct(private readonly InstallationProfile $profile) {}

    /** @return array<string,list<string>> */
    public static function filterRules(): array
    {
        return [
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'status' => ['sometimes', 'in:all,active,inactive'],
            'role_id' => ['sometimes', 'nullable', 'string', 'regex:/\A[1-9][0-9]{0,18}\z/'],
            'sort' => ['sometimes', 'in:name,last_sign_in,created_at'],
            'direction' => ['sometimes', 'in:asc,desc'],
        ];
    }

    /** @param array<string,mixed> $filters */
    public function filtered(array $filters): Builder
    {
        $query = DB::table('users')->useWritePdo();
        $search = trim($filters['q'] ?? '');
        if ($search !== '') {
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(users.name) LIKE ? ESCAPE '!'", [$like])
                ->orWhereRaw("LOWER(users.email) LIKE ? ESCAPE '!'", [$like])
                ->orWhereRaw("LOWER(users.username) LIKE ? ESCAPE '!'", [$like]));
        }
        match ($filters['status'] ?? 'all') {
            'active' => $query->whereNull('users.deactivated_at'),
            'inactive' => $query->whereNotNull('users.deactivated_at'),
            default => null,
        };
        if (isset($filters['role_id'])) {
            $roleId = $this->numericId($filters['role_id']);
            $query->whereExists(fn (Builder $q) => $q->selectRaw('1')->from('model_has_roles as assignment')
                ->join('app_role_definitions as definition', 'definition.role_id', '=', 'assignment.role_id')
                ->whereColumn('assignment.model_id', 'users.id')->where('assignment.model_type', User::class)
                ->where('assignment.role_id', $roleId)->whereNull('definition.archived_at'));
        }

        return $query;
    }

    /** @param array<string,mixed> $filters */
    public function ordered(Builder $query, array $filters): Builder
    {
        $direction = ($filters['direction'] ?? 'asc') === 'desc' ? 'desc' : 'asc';
        if (($filters['sort'] ?? 'name') === 'last_sign_in') {
            $query->orderByRaw('CASE WHEN users.last_sign_in_at IS NULL THEN 1 ELSE 0 END')
                ->orderBy('users.last_sign_in_at', $direction);
        } elseif (($filters['sort'] ?? 'name') === 'created_at') {
            $query->orderByRaw('CASE WHEN users.created_at IS NULL THEN 1 ELSE 0 END')
                ->orderBy('users.created_at', $direction);
        } else {
            $query->orderByRaw('LOWER(users.name) '.$direction);
        }

        return $query->orderBy('users.id');
    }

    /**
     * @param  array<string,mixed>  $filters
     * @return array{rows:Collection<int,\stdClass>,meta:array{current_page:int,per_page:int,total:int,last_page:int}}
     */
    public function page(array $filters): array
    {
        $query = $this->filtered($filters);
        $total = (clone $query)->count();
        $perPage = (int) ($filters['per_page'] ?? 20);
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min((int) ($filters['page'] ?? 1), $lastPage);
        $rows = $this->ordered($query, $filters)->forPage($page, $perPage)->get($this->summaryColumns());

        return ['rows' => $rows, 'meta' => ['current_page' => $page, 'per_page' => $perPage, 'total' => $total, 'last_page' => $lastPage]];
    }

    /** @return array{total:int,active:int,inactive:int} */
    public function statistics(): array
    {
        $counts = DB::table('users')->useWritePdo()->selectRaw('COUNT(*) AS total, COUNT(deactivated_at) AS inactive')->first();
        abort_unless($counts !== null, 503);

        return ['total' => (int) $counts->total, 'active' => (int) $counts->total - (int) $counts->inactive, 'inactive' => (int) $counts->inactive];
    }

    /** @return array{role_filters:list<array{id:string,name:string}>,role_filters_truncated:bool} */
    public function roleFilters(string $roleSearch): array
    {
        $roleOptions = DB::table('roles')->useWritePdo()
            ->join('app_role_definitions as definition', 'definition.role_id', '=', 'roles.id')
            ->where('roles.guard_name', 'web')->whereNull('definition.archived_at');
        if ($roleSearch !== '') {
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($roleSearch)).'%';
            $roleOptions->whereRaw("LOWER(roles.name) LIKE ? ESCAPE '!'", [$like]);
        }
        $roleRows = $roleOptions->orderByRaw('LOWER(roles.name)')->orderBy('roles.id')
            ->limit(101)->get(['roles.id', 'roles.name']);

        return [
            'role_filters' => $roleRows->take(100)->map(fn ($role) => ['id' => (string) $role->id, 'name' => (string) $role->name])->values()->all(),
            'role_filters_truncated' => $roleRows->count() > 100,
        ];
    }

    /** @return list<string> */
    public function summaryColumns(): array
    {
        return ['users.id', 'users.name', 'users.username', 'users.email', 'users.email_verified_at',
            'users.deactivated_at', 'users.last_sign_in_at', 'users.created_at', 'users.access_revision'];
    }

    /** @param list<\stdClass> $rows
     * @return list<array<string,mixed>>
     */
    public function summaries(array $rows, bool $includePresence = false): array
    {
        $ids = array_map(fn ($row) => $row->id, $rows);
        $presence = $includePresence ? app(Presence::class)->snapshots(array_map(fn ($id): string => (string) $id, $ids)) : [];
        $roleMap = DB::table('model_has_roles as assignment')->useWritePdo()
            ->join('roles', 'roles.id', '=', 'assignment.role_id')
            ->join('app_role_definitions as definition', 'definition.role_id', '=', 'assignment.role_id')
            ->where('assignment.model_type', User::class)->whereIn('assignment.model_id', $ids)
            ->whereNull('definition.archived_at')->where('roles.guard_name', 'web')->orderBy('roles.name')
            ->get(['assignment.model_id', 'roles.id', 'roles.name', 'definition.system_kind'])->groupBy('model_id');
        $teams = $this->profile->verifyMarker() === TeamsMode::TeamWorkspace;
        $teamMap = $teams ? DB::table('team_memberships as membership')->useWritePdo()
            ->join('teams', 'teams.id', '=', 'membership.team_id')
            ->whereIn('membership.user_id', $ids)->where('membership.active', true)->where('teams.active', true)
            ->groupBy('membership.user_id')->selectRaw('membership.user_id, COUNT(*) AS count')->pluck('count', 'user_id') : collect();

        return array_map(fn ($row): array => [
            'id' => (string) $row->id, 'name' => (string) $row->name,
            'username' => (string) $row->username, 'email' => (string) $row->email,
            'email_verified' => $row->email_verified_at !== null,
            'status' => $row->deactivated_at === null ? 'active' : 'inactive',
            'last_sign_in_at' => $row->last_sign_in_at === null ? null : Carbon::parse($row->last_sign_in_at, 'UTC')->toISOString(),
            'created_at' => $row->created_at === null ? null : Carbon::parse($row->created_at, 'UTC')->toISOString(),
            'presence' => $presence[(string) $row->id]['state'] ?? 'unknown',
            'presence_last_seen_at' => $presence[(string) $row->id]['last_seen_at'] ?? null,
            'access_revision' => (int) $row->access_revision,
            'app_roles' => ($roleMap->get($row->id) ?? collect())->map(fn ($role) => ['id' => (string) $role->id, 'name' => (string) $role->name, 'protected' => $role->system_kind !== null])->values()->all(),
            'team_count' => $teams ? (int) ($teamMap->get($row->id) ?? 0) : null,
        ], $rows);
    }

    private function numericId(string $id): int
    {
        abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/', $id) === 1 && (string) (int) $id === $id, 404);

        return (int) $id;
    }
}
