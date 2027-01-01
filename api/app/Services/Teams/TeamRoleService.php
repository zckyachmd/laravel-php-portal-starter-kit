<?php

namespace App\Services\Teams;

use App\Models\Team;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Role writes run within the caller’s authorized team mutation transaction. */
final class TeamRoleService
{
    public function __construct(private readonly TeamMembershipService $memberships) {}

    /** @param array{name:string,description:?string,permissions:list<string>} $input */
    public function createLocked(Team $record, User $actor, array $input, bool $installer = false): TeamRole
    {
        PermissionCatalog::assertTeamRolePermissions($actor, $input['permissions']);
        $this->ensureRoleName($record, $input['name']);
        $role = TeamRole::create(['team_id' => $record->getKey(), 'name' => trim($input['name']), 'description' => trim($input['description'] ?? ''), 'active' => true]);
        $this->replacePermissions($record, $role, $input['permissions']);
        $this->memberships->recordChangeLocked($record, $actor, 'role.created', (string) $role->getKey(), ['permissions' => $input['permissions'], ...($installer ? ['actor_kind' => 'installer'] : [])]);

        return $role;
    }

    /** @param array{name:string,description:?string,permissions:list<string>} $input */
    public function updateLocked(Team $record, User $actor, string $role, array $input): void
    {
        $target = $this->role($record, $role);
        abort_unless($target->active, 409, 'The role is archived.');
        $before = $this->permissions($record, $target);
        PermissionCatalog::assertTeamRolePermissions($actor, $before);
        PermissionCatalog::assertTeamRolePermissions($actor, $input['permissions']);
        $this->ensureRoleName($record, $input['name'], $target);
        $target->update(['name' => trim($input['name']), 'description' => trim($input['description'] ?? '')]);
        $this->advanceRoleVersion($target);
        $this->memberships->bumpAffectedUserRevisionsLocked($record, (string) $target->getKey());
        $this->replacePermissions($record, $target, $input['permissions']);
        $this->memberships->recordChangeLocked($record, $actor, 'role.updated', (string) $target->getKey(), ['previous_permissions' => $before, 'permissions' => $input['permissions']]);
    }

    public function setActiveLocked(Team $record, User $actor, string $role, bool $active, string $reason): void
    {
        $target = $this->role($record, $role);
        abort_if($target->active === $active, 409, 'Role state changed.');
        PermissionCatalog::assertTeamRolePermissions($actor, $this->permissions($record, $target));
        if (! $active) {
            $this->memberships->assertRoleArchiveSafeLocked($record, $target);
        }
        $target->update(['active' => $active]);
        $this->advanceRoleVersion($target);
        $detached = 0;
        if (! $active) {
            $this->memberships->bumpAffectedUserRevisionsLocked($record, (string) $target->getKey());
            $detached = DB::table('team_role_assignments')->where('team_id', $record->getKey())->where('team_role_id', $target->getKey())->delete();
        }
        $this->memberships->recordChangeLocked($record, $actor, $active ? 'role.restored' : 'role.archived', (string) $target->getKey(), ['reason' => trim($reason), 'detached_assignments' => $detached]);
    }

    private function role(Team $team, string $id): TeamRole
    {
        return TeamRole::query()->where('team_id', $team->getKey())->whereKey($id)->lockForUpdate()->firstOrFail();
    }

    /** @return list<string> */
    private function permissions(Team $team, TeamRole $role): array
    {
        return DB::table('team_role_permissions')->where('team_id', $team->getKey())->where('team_role_id', $role->getKey())->orderBy('permission_key')->pluck('permission_key')->all();
    }

    /** @param list<string> $permissions */
    private function replacePermissions(Team $team, TeamRole $role, array $permissions): void
    {
        DB::table('team_role_permissions')->where('team_id', $team->getKey())->where('team_role_id', $role->getKey())->delete();
        foreach ($permissions as $permission) {
            DB::table('team_role_permissions')->insert(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'permission_key' => $permission]);
        }
    }

    private function advanceRoleVersion(TeamRole $role): void
    {
        abort_if($role->version >= 9007199254740990 || $role->definition_version >= 9007199254740990, 503, 'Role version unavailable.');
        $role->increment('version', 1, ['definition_version' => $role->definition_version + 1]);
    }

    private function ensureRoleName(Team $team, string $name, ?TeamRole $exclude = null): void
    {
        $query = TeamRole::query()->where('team_id', $team->getKey())->whereRaw('LOWER(name) = ?', [mb_strtolower(trim($name))]);
        if ($exclude !== null) {
            $query->whereKeyNot($exclude->getKey());
        }
        if ($query->exists() || in_array(mb_strtolower(trim($name)), ['team admin', 'super admin'], true)) {
            throw ValidationException::withMessages(['name' => ['Choose a distinct non-protected role name within this team.']]);
        }
    }
}
