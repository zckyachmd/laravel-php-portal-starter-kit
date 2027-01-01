<?php

namespace App\Queries\Roles;

use App\Models\User;
use App\Services\Access\PermissionCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** @phpstan-type AppRole array{id:string,name:string,description:?string,protected:bool,archived:bool,version:int,assigned_users:int,permissions:list<string>} */
final class AppRoleQuery
{
    /** @return array{items:list<AppRole>,page:int,per_page:int,total:int} */
    public function list(string $status, string $search, string $sort, string $direction, int $page): array
    {
        $query = $this->query();
        if ($status !== 'all') {
            $status === 'archived' ? $query->whereNotNull('roles.archived_at') : $query->whereNull('roles.archived_at');
        }
        if ($search !== '') {
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(roles.name) LIKE ? ESCAPE '!'", [$like])->orWhereRaw("LOWER(roles.description) LIKE ? ESCAPE '!'", [$like]));
        }
        $total = (clone $query)->count();
        $perPage = 20;
        $page = min($page, max(1, (int) ceil($total / $perPage)));
        $query->orderBy($sort === 'assigned_users' ? 'assigned_users' : 'roles.name_key', $direction)->orderBy('roles.id');
        $rows = $query->forPage($page, $perPage)->get();
        $permissions = $this->permissionsFor($rows->pluck('id')->map(fn ($id): int => (int) $id)->values()->all());

        return ['items' => array_values($rows->map(fn ($row): array => $this->present($row, $permissions[(int) $row->id] ?? []))->all()), 'page' => $page, 'per_page' => $perPage, 'total' => $total];
    }

    /** @return AppRole */
    public function show(string $id): array
    {
        $roleId = self::id($id);
        $row = $this->query()->where('roles.id', $roleId)->first();
        abort_unless($row !== null, 404);

        return $this->present($row, $this->permissionsFor([$roleId])[$roleId] ?? []);
    }

    /** @return array{role_id:string,items:list<array{id:string,name:string,email:string,status:string}>,page:int,per_page:int,total:int} */
    public function assignments(string $id, string $search, int $page): array
    {
        $roleId = self::id($id);
        abort_unless($this->definitions()->where('roles.id', $roleId)->exists(), 404);
        $query = DB::table('users')->useWritePdo()
            ->join('model_has_roles as assignment', 'assignment.model_id', '=', 'users.id')
            ->where('assignment.model_type', User::class)->where('assignment.role_id', $roleId);
        if ($search !== '') {
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(users.name) LIKE ? ESCAPE '!'", [$like])->orWhereRaw("LOWER(users.email) LIKE ? ESCAPE '!'", [$like]));
        }
        $total = (clone $query)->count();
        $page = min($page, max(1, (int) ceil($total / 20)));
        $rows = $query->orderBy('users.name')->orderBy('users.id')->forPage($page, 20)->get(['users.id', 'users.name', 'users.email', 'users.deactivated_at']);

        return ['role_id' => $id, 'items' => array_values($rows->map(fn ($row): array => ['id' => (string) $row->id, 'name' => (string) $row->name, 'email' => (string) $row->email, 'status' => $row->deactivated_at === null ? 'active' : 'inactive'])->all()), 'page' => $page, 'per_page' => 20, 'total' => $total];
    }

    private function definitions(): Builder
    {
        return DB::table('roles')->useWritePdo()->whereNotNull('roles.name_key')->where('roles.guard_name', 'web');
    }

    private function query(): Builder
    {
        return $this->definitions()->select(['roles.id', 'roles.name', 'roles.description', 'roles.system_kind', 'roles.archived_at', 'roles.version'])
            ->selectSub(DB::table('model_has_roles')->whereColumn('model_has_roles.role_id', 'roles.id')->where('model_type', User::class)->selectRaw('COUNT(*)'), 'assigned_users');
    }

    /**
     * @param  list<int>  $roleIds
     * @return array<int,list<string>>
     */
    private function permissionsFor(array $roleIds): array
    {
        if ($roleIds === []) {
            return [];
        }

        $permissions = DB::table('role_has_permissions')->useWritePdo()
            ->join('permissions', 'permissions.id', '=', 'role_has_permissions.permission_id')
            ->whereIn('role_has_permissions.role_id', $roleIds)->where('guard_name', 'web')
            ->whereNotIn('permissions.name', PermissionCatalog::RETIRED_GLOBAL)
            ->orderBy('name')->get(['role_has_permissions.role_id', 'permissions.name']);
        $byRole = [];
        foreach ($permissions as $permission) {
            $byRole[(int) $permission->role_id][] = (string) $permission->name;
        }

        return $byRole;
    }

    /**
     * @param  list<string>  $permissions
     * @return AppRole
     */
    private function present(\stdClass $row, array $permissions): array
    {
        return ['id' => (string) $row->id, 'name' => (string) $row->name, 'description' => $row->description === null ? null : (string) $row->description, 'protected' => $row->system_kind !== null, 'archived' => $row->archived_at !== null, 'version' => (int) $row->version, 'assigned_users' => (int) $row->assigned_users, 'permissions' => $permissions];
    }

    public static function id(string $id): int
    {
        abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/', $id) === 1 && (string) (int) $id === $id, 404);

        return (int) $id;
    }
}
