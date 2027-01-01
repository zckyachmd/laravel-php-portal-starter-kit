<?php

namespace App\Queries\Users;

use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Access\UserAdministrationAccess;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use Illuminate\Support\Facades\DB;

final class UserDetailQuery
{
    public function __construct(
        private readonly UserDirectoryQuery $directory,
        private readonly UserAdministrationAccess $access,
        private readonly InstallationProfile $profile,
        private readonly PortalSession $portal,
    ) {}

    /** @return array<string,mixed> */
    public function detail(string $id, User $actor): array
    {
        $row = DB::table('users')->useWritePdo()->where('id', $id)->first([...$this->directory->summaryColumns(), 'users.two_factor_confirmed_at']);
        abort_unless($row !== null, 404);
        $summary = $this->directory->summaries([$row], includePresence: true)[0];
        $memberships = [];
        if ($this->profile->verifyMarker() === TeamsMode::TeamWorkspace) {
            $memberships = DB::table('team_memberships as membership')->useWritePdo()->join('teams', 'teams.id', '=', 'membership.team_id')
                ->where('membership.user_id', $id)->where('membership.active', true)->where('teams.active', true)
                ->orderBy('teams.name')->orderBy('teams.id')->get(['teams.id', 'teams.name', 'membership.team_admin'])
                ->map(fn ($team) => ['id' => (string) $team->id, 'name' => (string) $team->name, 'team_admin' => (bool) $team->team_admin])->values()->all();
        }
        $actions = $this->access->accountActions($actor, User::query()->useWritePdo()->findOrFail($id), $this->access->actions($actor));
        $assignable = [];
        if ($actions['can_assign'] && $summary['status'] === 'active' && $summary['email_verified']) {
            $permissions = $this->portal->grantedCapabilities($actor);
            $candidates = DB::table('roles')->useWritePdo()->whereNotNull('roles.name_key')
                ->where('roles.guard_name', 'web')->whereNull('roles.archived_at')->whereNull('roles.system_kind')
                ->orderBy('roles.name')->get(['roles.id', 'roles.name']);
            $byRole = DB::table('role_has_permissions')->useWritePdo()->join('permissions', 'permissions.id', '=', 'role_has_permissions.permission_id')
                ->whereIn('role_has_permissions.role_id', $candidates->pluck('id'))->whereNotIn('permissions.name', PermissionCatalog::RETIRED_GLOBAL)->get(['role_has_permissions.role_id', 'permissions.name'])->groupBy('role_id');
            $catalog = RuntimePermissionCatalog::global();
            foreach ($candidates as $role) {
                $keys = ($byRole->get($role->id) ?? collect())->pluck('name')->all();
                $valid = array_diff($keys, $permissions) === [] && array_diff($keys, array_keys($catalog)) === [];
                foreach ($keys as $key) {
                    $valid = $valid && isset($catalog[$key]) && array_diff($catalog[$key]['requires'], $keys) === [] && RuntimePermissionCatalog::canDelegateGlobal($actor, $key);
                }
                if ($valid) {
                    $assignable[] = ['id' => (string) $role->id, 'name' => (string) $role->name];
                }
            }
        }

        return [
            'user' => [...$summary, ...$actions,
                'memberships' => $memberships,
                'security' => ['mfa_enrolled' => $row->two_factor_confirmed_at !== null,
                    'passkey_count' => DB::table('passkeys')->useWritePdo()->where('user_id', $id)->count()]],
            ...$actions, 'assignable_app_roles' => $assignable,
        ];
    }
}
