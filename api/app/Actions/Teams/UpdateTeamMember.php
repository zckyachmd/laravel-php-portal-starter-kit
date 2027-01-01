<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;

final class UpdateTeamMember
{
    public function __construct(
        private readonly TeamAccess $access,
        private readonly TeamMembershipService $memberships,
    ) {}

    /** @param array{role_ids:list<string>,team_admin?:bool} $input */
    public function execute(Team $record, User $actor, Request $request, string $membership, array $input): void
    {
        $member = $this->memberships->lockMembership($record, $membership);
        $admin = $input['team_admin'] ?? $member->team_admin;
        if ($admin !== $member->team_admin) {
            $this->access->authorize($actor, $record, 'manage_admins', TeamWorkspaceAccess::scopedRequest($request));
        }
        $roleIds = $input['role_ids'];
        $before = $this->memberships->assignedRolesLocked($record, $member);
        // Both removal and addition of grants must be inside the actor's delegation scope.
        $this->access->assertRoleGrant($actor, $record, $this->memberships->rolePermissions($record, $before), workspace: TeamWorkspaceAccess::scopedRequest($request));
        $this->access->assertRoleGrant($actor, $record, $this->memberships->rolePermissions($record, $roleIds), workspace: TeamWorkspaceAccess::scopedRequest($request));
        $this->memberships->updateLocked($record, $member, $roleIds, $admin);
        $this->memberships->recordChangeLocked($record, $actor, 'member.updated', (string) $member->getKey(), ['previous_role_ids' => $before, 'role_ids' => $roleIds, 'team_admin' => $admin]);
    }
}
