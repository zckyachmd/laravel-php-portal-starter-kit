<?php

use App\Enums\Notifications\AccountNoticeType;
use App\Models\AccountNotice;
use App\Models\PushSubscription;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('uses an owner bound bell scope without including chat or unknown notices', function (): void {
    $owner = User::factory()->create();
    $other = User::factory()->create();
    $visible = (string) Str::uuid7();
    foreach ([
        [$visible, $owner, AccountNoticeType::PasswordChanged->value],
        [(string) Str::uuid7(), $owner, AccountNoticeType::ChatMessage->value],
        [(string) Str::uuid7(), $owner, 'fixture.unknown'],
        [(string) Str::uuid7(), $other, AccountNoticeType::PasswordChanged->value],
    ] as [$id, $user, $type]) {
        DB::table('account_notices')->insert([
            'id' => $id, 'user_id' => $user->getKey(), 'type' => $type,
            'created_at' => now(), 'read_at' => null,
        ]);
    }

    $notice = $owner->accountNotices()->getQuery()->visibleInBell()->useWritePdo()->sole();
    expect($notice)->toBeInstanceOf(AccountNotice::class)
        ->and($notice->getKey())->toBe($visible)
        ->and($notice->user->is($owner))->toBeTrue()
        ->and($notice->read_at)->toBeNull();
});

it('redacts push consent and binding internals even when a subscription model is serialized', function (): void {
    $owner = User::factory()->create();
    $other = User::factory()->create();
    $ownerBinding = str_repeat('a', 64);
    $unrelatedBinding = str_repeat('b', 64);
    foreach ([[$owner, $ownerBinding], [$other, $unrelatedBinding]] as [$user, $binding]) {
        DB::table('push_subscriptions')->insert([
            'id' => (string) Str::uuid7(), 'user_id' => $user->getKey(),
            'session_binding' => $binding, 'endpoint_hash' => hash('sha256', $binding),
            'encrypted_subscription' => 'synthetic-encrypted-content',
            'credential_proof' => str_repeat('c', 64), 'access_revision' => 3,
            'authentication_version' => 4, 'vapid_key_hash' => str_repeat('d', 64),
            'expires_at' => now()->addDay(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    $subscription = $owner->pushSubscriptions()->getQuery()->boundToSession($ownerBinding)->useWritePdo()->sole();
    expect($subscription)->toBeInstanceOf(PushSubscription::class)
        ->and($subscription->user->is($owner))->toBeTrue()
        ->and($subscription->access_revision)->toBe(3)
        ->and($owner->pushSubscriptions()->getQuery()->boundToSession($unrelatedBinding)->exists())->toBeFalse();
    $serialized = $subscription->toArray();
    foreach (['session_binding', 'endpoint_hash', 'encrypted_subscription', 'credential_proof', 'access_revision', 'authentication_version', 'vapid_key_hash'] as $field) {
        expect($serialized)->not->toHaveKey($field);
    }
});
