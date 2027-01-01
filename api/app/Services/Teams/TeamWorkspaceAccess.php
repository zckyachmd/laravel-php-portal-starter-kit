<?php

namespace App\Services\Teams;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Support\TeamIcon;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class TeamWorkspaceAccess
{
    public function __construct(private readonly InstallationProfile $profile, private readonly PortalSession $portal) {}

    public function enabled(): bool
    {
        return $this->profile->verifyMarker() === TeamsMode::TeamWorkspace;
    }

    /** A role must be active and belong to the very same membership/team. */
    public static function activeMemberships(): Builder
    {
        return DB::table('team_memberships as membership')->useWritePdo()
            ->where('membership.active', true)
            ->whereIn('membership.user_id', AppAdminInvariant::eligibleVerifiedAccounts()->select('users.id'))
            ->where(function (Builder $query): void {
                $query->where('membership.team_admin', true)->orWhereExists(function (Builder $roles): void {
                    $roles->selectRaw('1')->from('team_role_assignments as assignment')
                        ->join('team_roles as role', function ($join): void {
                            $join->on('role.team_id', '=', 'assignment.team_id')->on('role.id', '=', 'assignment.team_role_id');
                        })->whereColumn('assignment.team_id', 'membership.team_id')
                        ->whereColumn('assignment.membership_id', 'membership.id')->where('role.active', true);
                });
            });
    }

    public function hasEligibleWorkspace(User $user): bool
    {
        if (! $this->enabled()) {
            return false;
        }

        return self::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
            ->where('membership.user_id', $user->getKey())->where('team.active', true)->exists();
    }

    public function eligible(User $user, string $teamId): bool
    {
        if (! $this->enabled()) {
            return false;
        }

        return self::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
            ->where('membership.user_id', $user->getKey())->where('team.id', $teamId)->where('team.active', true)->exists();
    }

    public static function scopedRequest(Request $request): bool
    {
        // Only server-declared workspace routes can invoke the scoped controller context.
        return $request->routeIs('api.v1.workspace.*') && is_string($request->route('team'));
    }

    public function actor(Request $request): User
    {
        abort_unless($this->enabled(), 404);
        $state = $this->portal->state($request);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        abort_unless(in_array($state, ['authenticated', 'team_workspace'], true), 403);
        $team = $request->route('team');
        if (is_string($team)) {
            abort_unless($this->eligible($actor, $team), 404);
        }

        return $actor;
    }

    /** @return list<array{id:string,name:string,icon:?string,team_admin:bool,roles:list<array{id:string,name:string}>}> */
    public function memberships(User $actor): array
    {
        abort_unless($this->enabled(), 404);
        $rows = self::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
            ->where('membership.user_id', $actor->getKey())->where('team.active', true)
            ->orderByRaw('LOWER(team.name)')->orderBy('team.id')
            ->get(['team.id', 'team.name', 'team.icon', 'membership.id as membership_id', 'membership.team_admin']);
        $roles = DB::table('team_role_assignments as assignment')->useWritePdo()
            ->join('team_roles as role', function ($join): void {
                $join->on('role.team_id', '=', 'assignment.team_id')->on('role.id', '=', 'assignment.team_role_id');
            })->whereIn('assignment.membership_id', $rows->pluck('membership_id')->all())
            ->where('role.active', true)->orderBy('role.name')->orderBy('role.id')
            ->get(['assignment.membership_id', 'role.id', 'role.name'])->groupBy('membership_id');

        return $rows->map(fn ($row): array => [
            'id' => (string) $row->id, 'name' => $row->name, 'icon' => TeamIcon::normalize($row->icon), 'team_admin' => (bool) $row->team_admin,
            'roles' => $roles->get($row->membership_id, collect())->map(fn ($role): array => ['id' => (string) $role->id, 'name' => $role->name])->values()->all(),
        ])->all();
    }
}
