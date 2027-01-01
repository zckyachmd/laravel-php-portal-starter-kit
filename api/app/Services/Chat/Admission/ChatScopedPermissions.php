<?php

namespace App\Services\Chat\Admission;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\JoinClause;

/** Optional registry permissions stay separate from the legacy/bootstrap role catalogue. */
final class ChatScopedPermissions
{
    public function __construct(private readonly AddonPermissions $permissions, private readonly InstallationProfile $profile) {}

    /** @param list<string> $required */
    public function application(User $actor, array $required): bool
    {
        return $this->profile->verifyMarker() === TeamsMode::SingleWorkspace
            && $this->permissions->registered(AddonKey::Chat)
            && array_diff($required, $this->permissions->application(AddonKey::Chat)) === []
            && AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, ...$required])->where('users.id', $actor->getKey())->exists();
    }

    /** @param list<string> $required */
    public function membership(User $actor, string $team, array $required): ?string
    {
        if ($this->profile->verifyMarker() !== TeamsMode::TeamWorkspace || ! $this->permissions->registered(AddonKey::Chat)
            || array_diff($required, $this->permissions->team(AddonKey::Chat)) !== []) {
            return null;
        }
        $membership = TeamWorkspaceAccess::activeMemberships()
            ->join('teams as chat_team', 'chat_team.id', '=', 'membership.team_id')
            ->where('membership.user_id', $actor->getKey())->where('membership.team_id', $team)
            ->where('chat_team.active', true)->first(['membership.id']);
        if ($membership === null) {
            return null;
        }
        // Exact active same-membership/team role permissions, not administrator flag or global delegation.
        $granted = TeamWorkspaceAccess::activeMemberships()
            ->join('teams as chat_team', 'chat_team.id', '=', 'membership.team_id')
            ->join('team_role_assignments as chat_assignment', function (JoinClause $join): void {
                $join->on('chat_assignment.team_id', '=', 'membership.team_id')->on('chat_assignment.membership_id', '=', 'membership.id');
            })->join('team_roles as chat_role', function (JoinClause $join): void {
                $join->on('chat_role.team_id', '=', 'chat_assignment.team_id')->on('chat_role.id', '=', 'chat_assignment.team_role_id');
            })->join('team_role_permissions as chat_permission', function (JoinClause $join): void {
                $join->on('chat_permission.team_id', '=', 'chat_role.team_id')->on('chat_permission.team_role_id', '=', 'chat_role.id');
            })->where('membership.id', $membership->id)->where('membership.team_id', $team)->where('membership.user_id', $actor->getKey())
            ->where('chat_team.active', true)->where('chat_role.active', true)
            ->whereIn('chat_permission.permission_key', $this->permissions->team(AddonKey::Chat))->distinct()->pluck('chat_permission.permission_key')->all();

        return array_diff($required, $granted) === [] ? (string) $membership->id : null;
    }
}
