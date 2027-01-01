<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Services\Access\InvitationService;
use App\Services\Access\JoinCodeService;
use App\Services\Teams\TeamMembershipService;

final class ChangeTeamState
{
    public function __construct(
        private readonly TeamMembershipService $memberships,
    ) {}

    /** @param array{reason:string} $input */
    public function execute(Team $record, User $actor, bool $active, array $input): void
    {
        abort_if($record->active === $active, 409, 'Team state changed.');
        if ($active) {
            $this->memberships->assertRestorableLocked($record);
        }
        $this->memberships->bumpAffectedUserRevisionsLocked($record);
        $record->update(['active' => $active]);
        if (! $active) {
            app(InvitationService::class)->invalidateTeamLocked($actor, $record);
            app(JoinCodeService::class)->invalidateTeamLocked($record);
        }
        $this->memberships->recordChangeLocked($record, $actor, $active ? 'team.restored' : 'team.archived', (string) $record->getKey(), ['reason' => trim($input['reason'])]);
    }
}
