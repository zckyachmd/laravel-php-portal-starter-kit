<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;

final class RemoveTeamMember
{
    public function __construct(
        private readonly TeamAccess $access,
        private readonly TeamMembershipService $memberships,
    ) {}

    /** @param array{reason:string} $input */
    public function execute(Team $record, User $actor, Request $request, string $membership, array $input): void
    {
        $member = $this->memberships->lockMembership($record, $membership);
        if ($member->team_admin) {
            $this->access->authorize($actor, $record, 'manage_admins', TeamWorkspaceAccess::scopedRequest($request));
        }
        $before = $this->memberships->assignedRolesLocked($record, $member);
        $this->access->assertRoleGrant($actor, $record, $this->memberships->rolePermissions($record, $before), workspace: TeamWorkspaceAccess::scopedRequest($request));
        $this->memberships->removeLocked($record, $member);
        $this->memberships->recordChangeLocked($record, $actor, 'member.removed', (string) $member->getKey(), ['role_ids' => $before, 'reason' => trim($input['reason'])]);
    }
}
