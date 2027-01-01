<?php

use App\Jobs\SendPresenceInvalidation;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\TeamIcon;

it('resolves team services from native container ownership and retains pure icon normalization', function (): void {
    expect(app(TeamAccess::class))->toBeInstanceOf(TeamAccess::class)
        ->and(app(TeamWorkspaceAccess::class))->toBeInstanceOf(TeamWorkspaceAccess::class)
        ->and(app(TeamMembershipService::class))->toBeInstanceOf(TeamMembershipService::class)
        ->and(TeamIcon::normalize('lucide:users'))->toBe('lucide:users')
        ->and(TeamIcon::normalize('unknown'))->toBeNull()
        ->and(TeamIcon::normalize(null))->toBeNull();
});

it('preserves the exact canonical UUID presence job wire contract', function (): void {
    // The fresh canonical queue contract has an exact user UUID and no numeric compatibility path.
    $payload = 'O:33:"App\\Jobs\\SendPresenceInvalidation":4:{s:9:"accountId";s:36:"01957d3c-d955-7a2d-9a2e-9d782e123456";s:7:"version";i:456;s:10:"connection";s:8:"database";s:5:"queue";s:8:"realtime";}';
    expect(serialize(new SendPresenceInvalidation('01957d3c-d955-7a2d-9a2e-9d782e123456', 456)))->toBe($payload);
    $job = unserialize($payload);
    expect($job)->toBeInstanceOf(SendPresenceInvalidation::class)
        ->and($job->accountId)->toBe('01957d3c-d955-7a2d-9a2e-9d782e123456')
        ->and($job->version)->toBe(456)
        ->and($job->connection)->toBe('database')
        ->and($job->queue)->toBe('realtime');
});
