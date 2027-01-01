<?php

use App\Models\User;
use App\Support\CanonicalUserId;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

it('assigns exactly one canonical UUIDv7 key and an independent stable passkey handle even with muted model events', function (): void {
    $normal = User::factory()->create();
    $quiet = User::withoutEvents(fn () => User::factory()->create());
    foreach ([$normal, $quiet] as $user) {
        expect(CanonicalUserId::valid($user->getKey()))->toBeTrue()
            ->and($user->getIncrementing())->toBeFalse()
            ->and($user->getKeyType())->toBe('string')
            ->and($user->getPasskeyUserHandle())->toMatch('/\\A[0-9a-f]{64}\\z/')
            ->and($user->fresh()->getPasskeyUserHandle())->toBe($user->getPasskeyUserHandle())
            ->and($user->toArray())->not->toHaveKey('passkey_user_handle');
    }
    expect($normal->getKey())->not->toBe($quiet->getKey())
        ->and($normal->getPasskeyUserHandle())->not->toBe($quiet->getPasskeyUserHandle());
    $primary = array_values(array_filter(Schema::getIndexes('users'), fn (array $index) => $index['primary']));
    expect($primary)->toHaveCount(1)->and($primary[0]['columns'])->toBe(['id']);
    expect(Schema::hasColumn('users', 'identity_uuid'))->toBeFalse();
});
