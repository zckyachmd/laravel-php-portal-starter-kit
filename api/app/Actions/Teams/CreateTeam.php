<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Services\Access\AccessRequestService;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Support\TeamIcon;

final class CreateTeam
{
    public function __construct(
        private readonly TeamAccess $access,
        private readonly TeamMembershipService $memberships,
        private readonly AccessRequestService $requests,
    ) {}

    /** @param array{name:string,description:?string,icon?:?string,initial_admin_user_id:string,access_requests_open?:bool} $input */
    public function execute(User $actor, array $input): Team
    {
        abort_unless($this->access->global($actor, TeamAccess::MANAGE) && $this->access->global($actor, TeamAccess::MEMBERS)
            && $this->access->global($actor, TeamAccess::ADMINS), 403);
        $recipient = $this->memberships->lockRecipient($input['initial_admin_user_id']);
        $this->memberships->assertEligible($recipient);
        $record = Team::create(['name' => trim($input['name']), 'description' => trim($input['description'] ?? ''), 'icon' => $input['icon'] ?? null, 'active' => true, 'access_requests_open' => $input['access_requests_open'] ?? false])->refresh();
        $membership = $this->memberships->grantLocked($record, $recipient, [], true);
        $this->requests->supersedeByDirectAssignmentLocked($actor, $recipient->fresh(), $record);
        $this->memberships->recordChangeLocked($record, $actor, 'team.created', (string) $record->getKey(), ['initial_admin_membership_id' => $membership->getKey(), 'access_requests_open' => $record->access_requests_open, 'icon' => TeamIcon::normalize($record->icon)]);

        return $record;
    }
}
