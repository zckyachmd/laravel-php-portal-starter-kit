<?php

namespace App\Services\Access;

use App\Models\Team;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use stdClass;

final class JoinCodeOfferAccess
{
    public function __construct(private readonly AdmissionAccess $access, private readonly TeamAccess $teams, private readonly TeamMembershipService $memberships) {}

    public function available(): bool
    {
        return $this->access->teamsEnabled() && DB::table('permissions')->useWritePdo()->where('name', TeamAccess::JOIN_CODES)->where('guard_name', 'web')->exists();
    }

    public function manager(Request $request, string $teamId, bool $lock = false): array
    {
        abort_unless($this->available(), 404);
        $actor = $this->access->actor($request, manager: true, lock: $lock);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        abort_unless($workspace || $this->teams->global($actor, TeamAccess::JOIN_CODES), 403);
        $team = $this->access->team($teamId, lock: $lock);
        abort_unless($team instanceof Team && $this->teams->canManageJoinCodes($actor, $team, $workspace), 403);

        return [$actor, $team, $workspace];
    }

    public function currentIssuer(stdClass $row, Team $team, bool $lock = false): array
    {
        $query = User::query()->useWritePdo()->whereKey($row->issuer_user_id);
        $issuer = ($lock ? $query->lockForUpdate() : $query)->firstOrFail();
        $workspace = (bool) $row->issuer_workspace;
        abort_unless(AppAdminInvariant::eligibleVerifiedAccounts()->where('users.id', $issuer->getKey())->exists() && $issuer->isActive() && $issuer->hasVerifiedEmail() && (int) $issuer->access_revision === (int) $row->issuer_revision && $this->teams->canManageJoinCodes($issuer, $team, $workspace), 409);
        if ($workspace) {
            abort_unless(app(TeamWorkspaceAccess::class)->eligible($issuer, (string) $team->getKey()), 409);
        }
        $role = $this->role($issuer, $team, (string) $row->team_role_id, $workspace);
        abort_unless((int) $role->definition_version === (int) $row->role_definition_version, 409);

        return [$issuer, $role];
    }

    public function role(User $actor, Team $team, string $roleId, bool $workspace): TeamRole
    {
        $role = TeamRole::query()->useWritePdo()->where('team_id', $team->getKey())->whereKey($roleId)->where('active', true)->firstOrFail();
        $permissions = $this->memberships->rolePermissions($team, [$roleId]);
        abort_if(DB::table('team_role_permissions')->useWritePdo()->where('team_id', $team->getKey())->where('team_role_id', $roleId)->where('permission_key', 'team.join_codes.manage')->exists(), 403, 'Choose an ordinary membership role.');
        $this->teams->assertRoleGrant($actor, $team, $permissions, TeamAccess::JOIN_CODES, $workspace);
        abort_unless((int) $role->definition_version >= 1, 503);

        return $role;
    }
}
