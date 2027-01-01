<?php

namespace App\Queries\Teams;

use App\Enums\Installation\TeamsMode;
use App\Services\Installation\InstallationProfile;
use Illuminate\Support\Facades\DB;

final class TeamMembershipDirectoryQuery
{
    public function __construct(private readonly InstallationProfile $profile) {}

    /**
     * Read a membership's active role identifiers from the product catalogue.
     * This is domain data, not an access decision or a permission grant.
     *
     * @return array{membership_id: string, role_ids: list<string>}|null
     */
    public function findActive(string $userId, string $teamId): ?array
    {
        if ($this->profile->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return null;
        }

        return self::readTeamWorkspaceMembership($userId, $teamId);
    }

    /**
     * Internal data query for an installed TeamWorkspace schema.
     * Returns only the exact membership and its active roles.
     *
     * @return array{membership_id: string, role_ids: list<string>}|null
     */
    public static function readTeamWorkspaceMembership(string $userId, string $teamId): ?array
    {
        $rows = DB::table('team_memberships as membership')->useWritePdo()
            ->join('teams as team', 'team.id', '=', 'membership.team_id')
            ->leftJoin('team_role_assignments as assignment', function ($join): void {
                $join->on('assignment.team_id', '=', 'membership.team_id')
                    ->on('assignment.membership_id', '=', 'membership.id');
            })
            ->leftJoin('team_roles as role', function ($join): void {
                $join->on('role.team_id', '=', 'assignment.team_id')
                    ->on('role.id', '=', 'assignment.team_role_id')
                    ->where('role.active', true);
            })
            ->where('membership.user_id', $userId)
            ->where('membership.team_id', $teamId)
            ->where('membership.active', true)
            ->where('team.active', true)
            ->orderBy('role.id')
            ->get(['membership.id as membership_id', 'role.id as role_id']);

        if ($rows->isEmpty()) {
            return null;
        }

        $roles = [];
        foreach ($rows as $row) {
            if (is_string($row->role_id)) {
                $roles[] = $row->role_id;
            }
        }

        return ['membership_id' => (string) $rows->first()->membership_id, 'role_ids' => $roles];
    }
}
