<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Services\Access\AccessRequestService;
use App\Services\Access\InvitationService;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;

final class AssignTeamMember
{
    public function __construct(
        private readonly TeamAccess $access,
        private readonly TeamMembershipService $memberships,
        private readonly AccessRequestService $requests,
    ) {}

    /** @param array{user_id:string,role_ids:list<string>,team_admin?:bool,recipient_username?:string} $input */
    public function execute(Team $record, User $actor, Request $request, array $input): void
    {
        $admin = $input['team_admin'] ?? false;
        if ($admin) {
            $this->access->authorize($actor, $record, 'manage_admins', TeamWorkspaceAccess::scopedRequest($request));
        }
        $roleIds = $input['role_ids'];
        $keys = $this->memberships->rolePermissions($record, $roleIds);
        $this->access->assertRoleGrant($actor, $record, $keys, workspace: TeamWorkspaceAccess::scopedRequest($request));
        $recipient = $this->memberships->lockRecipient($input['user_id']);
        if (TeamWorkspaceAccess::scopedRequest($request)) {
            abort_unless($recipient->username === $input['recipient_username'], 404);
        }
        $membership = $this->memberships->grantLocked($record, $recipient, $roleIds, $admin);
        $this->memberships->recordChangeLocked($record, $actor, 'member.assigned', (string) $membership->getKey(), ['role_ids' => $roleIds, 'team_admin' => $admin]);
        $this->requests->supersedeByDirectAssignmentLocked($actor, $recipient, $record);
        app(InvitationService::class)->supersedeByDirectAssignmentLocked($actor, $recipient, $record, $roleIds);
    }
}
