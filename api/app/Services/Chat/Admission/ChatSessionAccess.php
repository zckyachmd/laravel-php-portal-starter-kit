<?php

namespace App\Services\Chat\Admission;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Throwable;

/** Navigation hints only; every Chat endpoint reauthorizes the current scope and admission. */
final class ChatSessionAccess
{
    public function __construct(private readonly InstallationProfile $profile, private readonly AddonPermissions $permissions, private readonly AddonPolicy $policy, private readonly ChatScopedPermissions $scoped) {}

    /** @return array{application:bool,teams:list<string>,settings:bool}|null */
    public function forUser(User $user, string $state): ?array
    {
        if (! in_array($state, ['authenticated', 'team_workspace'], true)) {
            return null;
        }
        try {
            if (! $this->permissions->registered(AddonKey::Chat)) {
                return null;
            }
            $mode = $this->profile->verifyMarker();
            $settings = $state === 'authenticated' && AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, 'settings.chat.view'])->where('users.id', $user->getKey())->exists();
            $policy = $this->policy->current(AddonKey::Chat);
            $application = false;
            $teams = [];
            if ($policy['enabled'] && $policy['deployment_available']) {
                if ($mode === TeamsMode::SingleWorkspace) {
                    $application = $state === 'authenticated' && $this->scoped->application($user, ['chat.view']);
                } else {
                    $teams = TeamWorkspaceAccess::activeMemberships()
                        ->join('teams as chat_team', 'chat_team.id', '=', 'membership.team_id')
                        ->where('membership.user_id', $user->getKey())->where('chat_team.active', true)
                        ->whereExists(function (Builder $query): void {
                            $query->selectRaw('1')->from('team_role_assignments as assignment')
                                ->join('team_roles as role', fn ($join) => $join->on('role.team_id', '=', 'assignment.team_id')->on('role.id', '=', 'assignment.team_role_id'))
                                ->join('team_role_permissions as permission', fn ($join) => $join->on('permission.team_id', '=', 'role.team_id')->on('permission.team_role_id', '=', 'role.id'))
                                ->whereColumn('assignment.membership_id', 'membership.id')->whereColumn('assignment.team_id', 'membership.team_id')
                                ->where('role.active', true)->where('permission.permission_key', 'team.chat.view');
                        })->orderBy('membership.team_id')->distinct()->pluck('membership.team_id')->map(fn ($id): string => (string) $id)->values()->all();
                }
            }

            return $application || $settings || $teams !== [] ? ['application' => $application, 'teams' => $teams, 'settings' => $settings] : null;
        } catch (Throwable) {
            return null;
        }
    }
}
