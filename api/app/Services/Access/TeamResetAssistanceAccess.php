<?php

namespace App\Services\Access;

use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Services\Teams\TeamAccess;

final class TeamResetAssistanceAccess
{
    public function __construct(private readonly AdmissionAccess $admission, private readonly TeamAccess $teams) {}

    public function authorize(User $actor, User $target, Team $team): void
    {
        $scope = $this->teams->scoped($actor, $team);
        abort_unless($actor->isActive() && $actor->hasVerifiedEmail() && $this->admission->hasEntry($actor)
            && $scope['admin'] && in_array('team.members.reset_email', $scope['permissions'], true)
            && $team->active, 403);
        abort_if($actor->is($target), 403);
        abort_unless(TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $target->getKey())->where('active', true)->exists(), 404);
        abort_unless($target->isActive() && $target->hasVerifiedEmail() && filled($target->getAuthPassword()), 409, 'The account is not eligible.');
    }
}
