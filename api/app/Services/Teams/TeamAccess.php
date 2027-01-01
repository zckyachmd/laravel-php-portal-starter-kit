<?php

namespace App\Services\Teams;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class TeamAccess
{
    public const VIEW = 'teams.view';

    public const MANAGE = 'teams.manage';

    public const MEMBERS = 'teams.members.manage';

    public const ADMINS = 'teams.admins.manage';

    public const ROLES = 'teams.roles.manage';

    public const JOIN_CODES = 'teams.join_codes.manage';

    public const INVITATIONS = 'teams.invitations.manage';

    public const REQUESTS = 'teams.requests.manage';

    public const ACTIVITY = 'teams.activity.view';

    public const AUDIT = 'teams.audit.view';

    public function __construct(private readonly InstallationProfile $profile, private readonly PortalSession $portal) {}

    public function actor(Request $request): User
    {
        if (TeamWorkspaceAccess::scopedRequest($request)) {
            return app(TeamWorkspaceAccess::class)->actor($request);
        }
        $this->requireMode();
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);

        return $actor;
    }

    public function requireMode(): void
    {
        abort_unless($this->profile->verifyMarker() === TeamsMode::TeamWorkspace, 404);
    }

    public function global(User $actor, string $permission = self::VIEW): bool
    {
        $grants = $this->portal->grantedCapabilities($actor);

        return $actor->hasVerifiedEmail() && $actor->getAttribute('deactivated_at') === null
            && in_array(PortalSession::ENTRY_PERMISSION, $grants, true)
            && in_array(self::VIEW, $grants, true)
            && in_array($permission, $grants, true);
    }

    /** @return array{member:bool,admin:bool,permissions:list<string>} */
    public function scoped(User $actor, Team $team): array
    {
        if (! $team->active || ! $actor->hasVerifiedEmail() || $actor->getAttribute('deactivated_at') !== null) {
            return ['member' => false, 'admin' => false, 'permissions' => []];
        }
        $membership = DB::table('team_memberships')->useWritePdo()
            ->where('team_id', $team->getKey())->where('user_id', $actor->getKey())->where('active', true)->first();
        if ($membership === null) {
            return ['member' => false, 'admin' => false, 'permissions' => []];
        }
        $keys = DB::table('team_role_assignments as assignment')->useWritePdo()
            ->join('team_roles as role', function ($join): void {
                $join->on('role.team_id', '=', 'assignment.team_id')->on('role.id', '=', 'assignment.team_role_id');
            })
            ->join('team_role_permissions as permission', function ($join): void {
                $join->on('permission.team_id', '=', 'role.team_id')->on('permission.team_role_id', '=', 'role.id');
            })
            ->where('assignment.team_id', $team->getKey())->where('assignment.membership_id', $membership->id)
            ->where('role.active', true)->distinct()->orderBy('permission.permission_key')->pluck('permission.permission_key')->all();

        return ['member' => true, 'admin' => (bool) $membership->team_admin, 'permissions' => array_values(array_intersect($keys, array_keys(RuntimePermissionCatalog::team())))];
    }

    /** @return array<string,bool> */
    public function capabilities(User $actor, Team $team, bool $workspace = false): array
    {
        $own = $this->scoped($actor, $team);
        $active = $team->active;
        $global = ! $workspace && $this->global($actor);
        $view = $global || $own['member'];

        return [
            'view' => $view,
            'manage' => $global && $this->global($actor, self::MANAGE),
            'view_members' => $global || $own['admin'] || in_array('team.members.view', $own['permissions'], true),
            'manage_members' => $active && (($global && $this->global($actor, self::MEMBERS)) || $own['admin']),
            'manage_admins' => $active && (($global && $this->global($actor, self::MEMBERS) && $this->global($actor, self::ADMINS)) || ($workspace && $own['admin'])),
            'view_roles' => $global && $this->global($actor, self::ROLES),
            'manage_roles' => $active && $global && $this->global($actor, self::ROLES),
            'manage_join_codes' => $this->canManageJoinCodes($actor, $team, $workspace),
            'manage_invitations' => $active && isset(PermissionCatalog::availableGlobal()[self::INVITATIONS]) && (($global && $this->global($actor, self::INVITATIONS)) || $own['admin']),
            'manage_requests' => $active && (($global && $this->global($actor, self::REQUESTS) && $this->global($actor, self::MEMBERS)) || $own['admin']),
            'view_activity' => $workspace ? in_array('team.activity.view', $own['permissions'], true) : ($global && $this->global($actor, self::ACTIVITY)),
            'view_audit' => $workspace ? in_array('team.audit.view', $own['permissions'], true) : ($global && $this->global($actor, self::AUDIT)),
            'request_reset_email' => ! $workspace && $active && $own['admin'] && in_array('team.members.reset_email', $own['permissions'], true),
        ];
    }

    public function canManageJoinCodes(User $actor, Team $team, bool $workspace = false): bool
    {
        if (! $team->active || ! isset(PermissionCatalog::availableGlobal()[self::JOIN_CODES])) {
            return false;
        }
        if (! $workspace) {
            return $this->global($actor, self::JOIN_CODES);
        }
        $scope = $this->scoped($actor, $team);

        return $scope['admin'] && in_array('team.join_codes.manage', $scope['permissions'], true);
    }

    public function canViewRoleOptions(User $actor, Team $team, bool $workspace = false): bool
    {
        $caps = $this->capabilities($actor, $team, $workspace);

        return $caps['view_members'] && ($caps['manage_members'] || (! $workspace && $this->global($actor)));
    }

    public function authorize(User $actor, Team $team, string $capability, bool $workspace = false): void
    {
        $caps = $this->capabilities($actor, $team, $workspace);
        abort_unless($caps['view'], 404);
        abort_unless($caps[$capability] ?? false, 403);
    }

    /** @param list<string> $keys */
    public function assertRoleGrant(User $actor, Team $team, array $keys, string $action = self::MEMBERS, bool $workspace = false): void
    {
        abort_unless($this->canGrantRoles($actor, $team, $keys, $action, $workspace), 403, 'The selected role exceeds your delegation scope.');
    }

    /** @param list<string> $keys */
    public function canGrantRoles(User $actor, Team $team, array $keys, string $action = self::MEMBERS, bool $workspace = false): bool
    {
        $grantable = $this->grantableRoleKeys($actor, $team, $action, $workspace);

        return $grantable !== null && array_diff($keys, $grantable) === [];
    }

    /** @return list<string>|null */
    public function grantableRoleKeys(User $actor, Team $team, string $action, bool $workspace = false): ?array
    {
        if (! in_array($action, [self::MEMBERS, self::INVITATIONS, self::REQUESTS, self::JOIN_CODES], true) || ! $team->active || ! isset(PermissionCatalog::availableGlobal()[$action])) {
            return null;
        }
        if ($action === self::JOIN_CODES && ! $this->canManageJoinCodes($actor, $team, $workspace)) {
            return null;
        }
        if (! $workspace && $this->global($actor, $action)) {
            return array_keys(array_filter(RuntimePermissionCatalog::team(), fn (array $definition, string $key): bool => $this->global($actor, $definition['delegate']) && RuntimePermissionCatalog::canDelegateTeam($actor, $key), ARRAY_FILTER_USE_BOTH));
        }
        $scope = $this->scoped($actor, $team);

        return $scope['admin'] ? array_values(array_unique(array_merge(['team.members.view'], $scope['permissions']))) : null;
    }
}
