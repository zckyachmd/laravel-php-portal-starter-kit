<?php

namespace App\Access;

use App\Auth\PortalSession;
use App\Models\User;
use App\Realtime\AuthorizationInvalidation;
use App\Teams\TeamMembershipService;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use LogicException;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

/** @phpstan-type AppRole array{id:string,name:string,description:?string,protected:bool,archived:bool,version:int,assigned_users:int,permissions:list<string>} */
final class AppRoleDirectory
{
    /** @return array{items:list<AppRole>,page:int,per_page:int,total:int} */
    public function list(string $status, string $search, string $sort, string $direction, int $page): array
    {
        $query = $this->query();
        if ($status !== 'all') {
            $status === 'archived' ? $query->whereNotNull('definition.archived_at') : $query->whereNull('definition.archived_at');
        }
        if ($search !== '') {
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(roles.name) LIKE ? ESCAPE '!'", [$like])->orWhereRaw("LOWER(definition.description) LIKE ? ESCAPE '!'", [$like]));
        }
        $total = (clone $query)->count();
        $perPage = 20;
        $page = min($page, max(1, (int) ceil($total / $perPage)));
        $query->orderBy($sort === 'assigned_users' ? 'assigned_users' : 'definition.name_key', $direction)->orderBy('roles.id');
        $rows = $query->forPage($page, $perPage)->get();

        return ['items' => array_values($rows->map(fn ($row): array => $this->present($row))->all()), 'page' => $page, 'per_page' => $perPage, 'total' => $total];
    }

    /** @return AppRole */
    public function show(string $id): array
    {
        $roleId = $this->id($id);
        $row = $this->query()->where('roles.id', $roleId)->first();
        abort_unless($row !== null, 404);

        return $this->present($row);
    }

    /** @return array{role_id:string,items:list<array{id:string,name:string,email:string,status:string}>,page:int,per_page:int,total:int} */
    public function assignments(string $id, string $search, int $page): array
    {
        $this->show($id);
        $query = DB::table('users')->useWritePdo()
            ->join('model_has_roles as assignment', 'assignment.model_id', '=', 'users.id')
            ->where('assignment.model_type', User::class)->where('assignment.role_id', $this->id($id));
        if ($search !== '') {
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(users.name) LIKE ? ESCAPE '!'", [$like])->orWhereRaw("LOWER(users.email) LIKE ? ESCAPE '!'", [$like]));
        }
        $total = (clone $query)->count();
        $page = min($page, max(1, (int) ceil($total / 20)));
        $rows = $query->orderBy('users.name')->orderBy('users.id')->forPage($page, 20)->get(['users.id', 'users.name', 'users.email', 'users.deactivated_at']);

        return ['role_id' => $id, 'items' => array_values($rows->map(fn ($row): array => ['id' => (string) $row->id, 'name' => (string) $row->name, 'email' => (string) $row->email, 'status' => $row->deactivated_at === null ? 'active' : 'inactive'])->all()), 'page' => $page, 'per_page' => 20, 'total' => $total];
    }

    /** @param list<string> $permissions
     * @return AppRole
     */
    public function create(User $actor, string $name, ?string $description, array $permissions): array
    {
        $this->requireTransaction();
        PermissionCatalog::assertDelegable($actor, $permissions);
        $this->assertNameAvailable($name);
        $role = Role::query()->create(['name' => $name, 'guard_name' => 'web']);
        DB::table('app_role_definitions')->insert(['role_id' => $role->getKey(), 'name_key' => Str::lower($name), 'description' => $description, 'version' => 1]);
        $role->syncPermissions($permissions);
        $after = $this->show((string) $role->getKey());
        $this->audit($actor, (int) $role->getKey(), 'role_created', null, $after, 1);

        return $after;
    }

    /** @param list<string> $permissions
     * @return AppRole
     */
    public function update(User $actor, string $id, int $version, string $name, ?string $description, array $permissions): array
    {
        $this->requireTransaction();
        $old = $this->show($id);
        $this->assertMutable($old, $version, false);
        PermissionCatalog::assertDelegable($actor, $old['permissions']);
        PermissionCatalog::assertDelegable($actor, $permissions);
        $this->assertNameAvailable($name, $this->id($id));
        sort($permissions);
        if ($old['name'] === $name && $old['description'] === $description && $old['permissions'] === $permissions) {
            return $old;
        }
        $before = AppAdminInvariant::before();
        $beforeEntry = AppAdminInvariant::entryUserIds($this->assignedUserIds($id));
        $role = Role::query()->whereKey($this->id($id))->where('guard_name', 'web')->lockForUpdate()->firstOrFail();
        $role->update(['name' => $name]);
        $this->changeDefinition($id, $version, ['name_key' => Str::lower($name), 'description' => $description]);
        if ($old['permissions'] !== $permissions) {
            $role->syncPermissions($permissions);
            $this->bumpAssignedUsers($id);
        }
        AppAdminInvariant::assertPreserved($before);
        $this->assertTeamEntryPreserved($beforeEntry);
        $this->assertActorStillManages($actor);
        $after = $this->show($id);
        $this->audit($actor, $this->id($id), 'role_updated', $old, $after, $after['version']);

        return $after;
    }

    /** @return AppRole */
    public function archive(User $actor, string $id, int $version): array
    {
        $this->requireTransaction();
        $old = $this->show($id);
        $this->assertMutable($old, $version, false);
        PermissionCatalog::assertDelegable($actor, $old['permissions']);
        $before = AppAdminInvariant::before();
        $beforeEntry = AppAdminInvariant::entryUserIds($this->assignedUserIds($id));
        abort_if(DB::table('model_has_roles')->where('role_id', $this->id($id))->where('model_type', '<>', User::class)->exists(), 409, 'The role has unsupported assignments requiring review.');
        $this->changeDefinition($id, $version, ['archived_at' => now()]);
        $this->bumpAssignedUsers($id);
        DB::table('model_has_roles')->where('role_id', $this->id($id))->where('model_type', User::class)->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        AppAdminInvariant::assertPreserved($before);
        $this->assertTeamEntryPreserved($beforeEntry);
        $this->assertActorStillManages($actor);
        $after = $this->show($id);
        $this->audit($actor, $this->id($id), 'role_archived', $old, $after, $after['version']);

        return $after;
    }

    /** @return AppRole */
    public function restore(User $actor, string $id, int $version): array
    {
        $this->requireTransaction();
        $old = $this->show($id);
        $this->assertMutable($old, $version, true);
        PermissionCatalog::assertDelegable($actor, $old['permissions']);
        abort_unless($old['assigned_users'] === 0, 409, 'Archived roles cannot retain active assignments.');
        $this->changeDefinition($id, $version, ['archived_at' => null]);
        $after = $this->show($id);
        $this->audit($actor, $this->id($id), 'role_restored', $old, $after, $after['version']);

        return $after;
    }

    public function assignable(User $actor, string $id): Role
    {
        $current = $this->show($id);
        abort_if($current['protected'] || $current['archived'], 403, 'This role cannot be assigned.');
        PermissionCatalog::assertDelegable($actor, $current['permissions']);

        return Role::query()->whereKey($this->id($id))->where('guard_name', 'web')->firstOrFail();
    }

    public function grantLocked(User $actor, User $target, string $id): bool
    {
        $this->requireTransaction();
        abort_if($actor->is($target), 403, 'Self-assignment is not available.');
        abort_unless($target->deactivated_at === null && $target->hasVerifiedEmail(), 409, 'The account is not eligible for access.');
        $role = $this->assignable($actor, $id);
        if ($target->roles()->whereKey($role->getKey())->exists()) {
            return false;
        }
        $current = $this->show($id);
        $target->assignRole($role);
        $this->changeDefinition($id, $current['version'], []);
        $current = $this->show($id);
        $this->audit($actor, $this->id($id), 'role_assigned', null, ['target_user_id' => (string) $target->getKey()], $current['version']);

        return true;
    }

    public function removeLocked(User $actor, User $target, string $id): bool
    {
        $this->requireTransaction();
        abort_if($actor->is($target), 403, 'Self-assignment is not available.');
        $role = $this->assignable($actor, $id);
        if (! $target->roles()->whereKey($role->getKey())->exists()) {
            return false;
        }
        $before = AppAdminInvariant::before();
        $beforeEntry = AppAdminInvariant::entryUserIds([(int) $target->getKey()]);
        $current = $this->show($id);
        $target->removeRole($role);
        $this->changeDefinition($id, $current['version'], []);
        AppAdminInvariant::assertPreserved($before);
        $this->assertTeamEntryPreserved($beforeEntry);
        $current = $this->show($id);
        $this->audit($actor, $this->id($id), 'role_removed', ['target_user_id' => (string) $target->getKey()], [], $current['version']);

        return true;
    }

    /** @return list<int> */
    private function assignedUserIds(string $id): array
    {
        return DB::table('model_has_roles')->where('role_id', $this->id($id))->where('model_type', User::class)->pluck('model_id')->map(fn ($value): int => (int) $value)->values()->all();
    }

    /** @param list<int> $before */
    private function assertTeamEntryPreserved(array $before): void
    {
        $lost = array_values(array_diff($before, AppAdminInvariant::entryUserIds($before)));
        app(TeamMembershipService::class)->assertTeamAdminsAfterEntryLossLocked($lost);
    }

    private function assertActorStillManages(User $actor): void
    {
        $fresh = User::query()->useWritePdo()->whereKey($actor->getKey())->firstOrFail();
        $capabilities = app(PortalSession::class)->grantedCapabilities($fresh);
        abort_if(array_diff([PortalSession::ENTRY_PERMISSION, 'roles.view', 'roles.manage'], $capabilities) !== [], 409, 'Another authorized administrator must change this role.');
    }

    private function query(): Builder
    {
        return DB::table('roles')->useWritePdo()->join('app_role_definitions as definition', 'definition.role_id', '=', 'roles.id')
            ->where('roles.guard_name', 'web')
            ->select(['roles.id', 'roles.name', 'definition.description', 'definition.system_kind', 'definition.archived_at', 'definition.version'])
            ->selectSub(DB::table('model_has_roles')->whereColumn('model_has_roles.role_id', 'roles.id')->where('model_type', User::class)->selectRaw('COUNT(*)'), 'assigned_users');
    }

    /** @return AppRole */
    private function present(\stdClass $row): array
    {
        return ['id' => (string) $row->id, 'name' => (string) $row->name, 'description' => $row->description === null ? null : (string) $row->description, 'protected' => $row->system_kind !== null, 'archived' => $row->archived_at !== null, 'version' => (int) $row->version, 'assigned_users' => (int) $row->assigned_users, 'permissions' => DB::table('role_has_permissions')->useWritePdo()->join('permissions', 'permissions.id', '=', 'role_has_permissions.permission_id')->where('role_has_permissions.role_id', $row->id)->where('guard_name', 'web')->orderBy('name')->pluck('name')->all()];
    }

    private function id(string $id): int
    {
        abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/', $id) === 1 && (string) (int) $id === $id, 404);

        return (int) $id;
    }

    /** @param AppRole $role */
    private function assertMutable(array $role, int $version, bool $archived): void
    {
        abort_if($role['protected'], 403, 'Protected roles cannot be changed.');
        abort_unless($role['version'] === $version && $role['archived'] === $archived, 409, 'The role changed. Reload its current definition.');
    }

    private function assertNameAvailable(string $name, ?int $except = null): void
    {
        $key = Str::lower($name);
        if (in_array($key, ['super admin', 'team admin'], true) && ($except === null || DB::table('app_role_definitions')->where('role_id', $except)->value('name_key') !== $key)) {
            throw ValidationException::withMessages(['name' => ['Choose a non-reserved role name.']]);
        }
        $query = DB::table('app_role_definitions')->where('name_key', $key);
        if ($except !== null) {
            $query->where('role_id', '<>', $except);
        }
        if ($query->exists()) {
            throw ValidationException::withMessages(['name' => ['The role name is already in use.']]);
        }
    }

    /** @param array<string,mixed> $fields */
    private function changeDefinition(string $id, int $version, array $fields): void
    {
        abort_if($version >= 9007199254740990, 503);
        $query = DB::table('app_role_definitions')->where('role_id', $this->id($id))->where('version', $version);
        if ($fields !== []) {
            abort_if((clone $query)->where('definition_version', '>=', 9007199254740990)->exists(), 503);
            $fields['definition_version'] = DB::raw('definition_version + 1');
        }
        abort_unless($query->update([...$fields, 'version' => $version + 1]) === 1, 409, 'The role changed. Reload its current definition.');
    }

    private function bumpAssignedUsers(string $id): void
    {
        $query = DB::table('users')->whereIn('id', DB::table('model_has_roles')->where('role_id', $this->id($id))->where('model_type', User::class)->select('model_id'));
        abort_if((clone $query)->where('access_revision', '>=', 9007199254740990)->exists(), 503, 'Account access revision is unavailable.');
        $query->increment('access_revision');
        app(AuthorizationInvalidation::class)->affected($query);
    }

    /** @param array<string,mixed>|null $before
     * @param  array<string,mixed>  $after
     */
    private function audit(User $actor, int $roleId, string $event, ?array $before, array $after, int $version): void
    {
        DB::table('app_role_events')->insert(['id' => (string) Str::uuid7(), 'actor_user_id' => $actor->getKey(), 'role_id' => $roleId, 'event' => $event, 'previous' => $before === null ? null : json_encode($before, JSON_THROW_ON_ERROR), 'current' => json_encode($after, JSON_THROW_ON_ERROR), 'version' => $version, 'created_at' => now()]);
    }

    private function requireTransaction(): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Role mutation requires a transaction.');
    }
}
