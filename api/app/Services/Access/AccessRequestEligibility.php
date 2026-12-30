<?php

namespace App\Services\Access;

use App\Access\AdmissionAccess;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Teams\TeamWorkspaceAccess;

final class AccessRequestEligibility
{
    public function __construct(private readonly AdmissionAccess $access) {}

    public function assertRequestEligibility(User $target, ?Team $team): void
    {
        abort_unless($target->isActive() && $target->hasVerifiedEmail(), 403);
        abort_if($this->admitted($target), 409, 'Access is already available.');
        if ($team === null) {
            abort_if($this->access->hasEntry($target), 409, 'Application access is already available.');

            return;
        }
        abort_unless($this->access->canRequestTeam($target, $team), 409, 'The account is not eligible for this team.');
        abort_if(TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $target->getKey())->where('active', true)->exists(), 409, 'The account already belongs to this team.');
    }

    public function admitted(User $target): bool
    {
        return $this->access->hasEntry($target) || app(TeamWorkspaceAccess::class)->hasEligibleWorkspace($target);
    }
}
