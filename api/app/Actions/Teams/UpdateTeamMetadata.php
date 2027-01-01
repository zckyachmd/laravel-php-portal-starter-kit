<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Services\Teams\TeamMembershipService;
use App\Support\TeamIcon;

final class UpdateTeamMetadata
{
    public function __construct(
        private readonly TeamMembershipService $memberships,
    ) {}

    /** @param array{name:string,description:?string,icon?:?string,access_requests_open?:bool} $input */
    public function execute(Team $record, User $actor, array $input): void
    {
        abort_unless($record->active, 409, 'The team is archived.');
        $before = ['name' => $record->name, 'description' => $record->description, 'icon' => TeamIcon::normalize($record->icon), 'access_requests_open' => $record->access_requests_open];
        $next = ['name' => trim($input['name']), 'description' => trim($input['description'] ?? ''), 'icon' => array_key_exists('icon', $input) ? $input['icon'] : $before['icon'], 'access_requests_open' => $input['access_requests_open'] ?? $record->access_requests_open];
        if ($before === $next) {
            return;
        }
        $record->update($next);
        $this->memberships->recordChangeLocked($record, $actor, 'team.updated', (string) $record->getKey(), ['before' => $before, 'after' => $next]);
    }
}
