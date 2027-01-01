<?php

use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Notifications\AccountNoticeRecorder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

it('returns an empty private inbox only to accounts with portal access', function (): void {
    $this->getJson('/api/v1/account/notifications')->assertUnauthorized();
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('sample-password-notice')]);
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'sample-password-notice'])->assertOk();
    $this->getJson('/api/v1/account/notifications')->assertForbidden();
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $this->actingAs($user->fresh(), 'web');
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertExactJson([
        'items' => [], 'unread_count' => 0, 'next_cursor' => null,
    ])->assertHeader('Cache-Control', 'no-store, private');
});

it('paginates private notices, counts all unread, and marks only the current account', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('sample-notice-password')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $other = User::factory()->create();
    $inbox = app(AccountNoticeRecorder::class);
    DB::transaction(function () use ($user, $other, $inbox): void {
        for ($i = 0; $i < 22; $i++) {
            $inbox->record($user, AccountNoticeType::PasswordChanged);
        }
        $inbox->record($other, AccountNoticeType::PasswordChanged);
    });
    $otherId = DB::table('account_notices')->where('user_id', $other->id)->value('id');
    $base = '/api/v1/account/notifications';
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'sample-notice-password'])->assertOk();
    $first = $this->getJson($base)->assertOk()->assertJsonCount(20, 'items')->assertJsonPath('unread_count', 22)->json();
    expect(array_keys($first['items'][0]))->toBe(['id', 'type', 'created_at', 'read_at']);
    $last = $this->getJson($base.'?cursor='.$first['next_cursor'])->assertOk()->assertJsonCount(2, 'items')->assertJsonPath('next_cursor', null)->json();
    expect(array_intersect(array_column($first['items'], 'id'), array_column($last['items'], 'id')))->toBe([]);
    $this->getJson($base.'?filter=invalid')->assertUnprocessable();
    $this->getJson($base.'?cursor=invalid')->assertUnprocessable();
    $id = $first['items'][0]['id'];
    $this->postJson($base.'/'.$otherId.'/read')->assertNotFound();
    $this->postJson($base.'/'.$id.'/read')->assertNoContent();
    $readAt = DB::table('account_notices')->where('id', $id)->value('read_at');
    $this->travel(1)->minutes();
    $this->postJson($base.'/'.$id.'/read')->assertNoContent();
    expect(DB::table('account_notices')->where('id', $id)->value('read_at'))->toBe($readAt);
    $this->getJson($base.'?filter=unread')->assertOk()->assertJsonCount(20, 'items')->assertJsonPath('unread_count', 21)->assertJsonMissing(['id' => $id]);
    $this->postJson($base.'/read-all')->assertNoContent();
    $this->postJson($base.'/read-all')->assertNoContent();
    $this->getJson($base.'?filter=unread')->assertExactJson(['items' => [], 'unread_count' => 0, 'next_cursor' => null]);
    $this->assertDatabaseHas('account_notices', ['id' => $otherId, 'read_at' => null]);
});

it('shares the exact bell scope across paging, unread counts and read acknowledgements', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('sample-notice-password')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $other = User::factory()->create();
    $chat = (string) Str::uuid7();
    $unknown = (string) Str::uuid7();
    $foreign = (string) Str::uuid7();
    $export = (string) Str::uuid7();
    $announcement = (string) Str::uuid7();
    DB::transaction(function () use ($user, $other, $chat, $unknown, $foreign, $export, $announcement): void {
        app(AccountNoticeRecorder::class)->record($user, AccountNoticeType::PasswordChanged);
        app(AccountNoticeRecorder::class)->record($user, AccountNoticeType::AuthenticatorActivated);
        foreach ([
            [$chat, $user, AccountNoticeType::ChatMessage->value],
            [$unknown, $user, 'account.unknown_fixture'],
            [$foreign, $other, AccountNoticeType::PasswordChanged->value],
            [$export, $user, AccountNoticeType::ExportReady->value],
            [$announcement, $user, AccountNoticeType::NewsPublished->value],
        ] as [$id, $owner, $type]) {
            DB::table('account_notices')->insert(['id' => $id, 'user_id' => $owner->getKey(), 'type' => $type, 'created_at' => now(), 'read_at' => null]);
        }
    });
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'sample-notice-password'])->assertOk();
    $base = '/api/v1/account/notifications';
    $page = $this->getJson($base)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonCount(4, 'items')
        ->assertJsonPath('unread_count', 4)->assertJsonPath('next_cursor', null)->json();
    $items = collect($page['items'])->keyBy('id');
    expect($items->has($chat))->toBeFalse()
        ->and($items->has($unknown))->toBeFalse()
        ->and($items->has($foreign))->toBeFalse()
        ->and($items[$export]['download_available'])->toBeFalse()
        ->and(array_keys($items[$export]))->toBe(['id', 'type', 'created_at', 'read_at', 'download_available'])
        ->and($items[$announcement]['news_available'])->toBeFalse()
        ->and(array_keys($items[$announcement]))->toBe(['id', 'type', 'created_at', 'read_at', 'news_available']);
    foreach ([$chat, $unknown, $foreign] as $excluded) {
        $this->postJson($base.'/'.$excluded.'/read')->assertNotFound();
    }
    $this->postJson($base.'/read-all')->assertNoContent();
    $this->getJson($base.'?filter=unread')->assertExactJson(['items' => [], 'unread_count' => 0, 'next_cursor' => null]);
    $this->getJson($base)->assertOk()->assertJsonCount(4, 'items')->assertJsonPath('unread_count', 0);
    foreach ([$chat, $unknown, $foreign] as $excluded) {
        $this->assertDatabaseHas('account_notices', ['id' => $excluded, 'read_at' => null]);
    }
});

it('requires dedicated authorized source methods for non-security notice producers', function (): void {
    $user = User::factory()->create();
    $recorder = app(AccountNoticeRecorder::class);
    foreach ([AccountNoticeType::PushTest, AccountNoticeType::ExportReady, AccountNoticeType::NewsPublished, AccountNoticeType::ChatMessage] as $type) {
        expect(fn () => DB::transaction(fn () => $recorder->record($user, $type)))
            ->toThrow(LogicException::class, 'This notice requires its dedicated source.');
    }
    $this->assertDatabaseCount('account_notices', 0);
    DB::transaction(fn () => $recorder->record($user, AccountNoticeType::PasswordChanged));
    $this->assertDatabaseHas('account_notices', ['user_id' => $user->getKey(), 'type' => AccountNoticeType::PasswordChanged->value, 'read_at' => null]);
    $this->assertDatabaseCount('account_notices', 1);
});

it('records successful password changes only, atomically with the account operation', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('sample-notice-password')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'sample-notice-password'])->assertOk();
    $payload = ['current_password' => 'sample-notice-password', 'password' => 'replacement-notice-password', 'password_confirmation' => 'replacement-notice-password'];
    $this->patchJson('/api/v1/account/password', [...$payload, 'current_password' => 'incorrect'])->assertUnprocessable();
    $this->assertDatabaseCount('account_notices', 0);
    $this->patchJson('/api/v1/account/password', $payload)->assertNoContent();
    $this->assertDatabaseHas('account_notices', ['user_id' => $user->id, 'type' => 'account.password_changed', 'read_at' => null]);
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.type', 'account.password_changed')->assertJsonPath('unread_count', 1);
    expect(fn () => DB::transaction(function () use ($user): void {
        app(AccountNoticeRecorder::class)->record($user, AccountNoticeType::PasswordChanged);
        throw new LogicException('Synthetic transaction rollback');
    }))->toThrow(LogicException::class);
    $this->assertDatabaseCount('account_notices', 1);
});

it('notifies only when authenticator activation or recovery replacement actually completes', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('sample-notice-password')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'sample-notice-password'])->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'sample-notice-password'])->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');
    $otp = app(Google2FA::class)->getCurrentOtp($secret);
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => $otp])->assertOk();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk();
    $this->assertDatabaseCount('account_notices', 0);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertNoContent();
    $this->assertDatabaseHas('account_notices', ['user_id' => $user->id, 'type' => 'account.authenticator_activated']);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'sample-notice-password'])->assertCreated();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $candidate = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json('candidate_id');
    $this->assertDatabaseCount('account_notices', 1);
    $this->deleteJson('/api/v1/auth/user/two-factor-recovery-codes/pending', ['candidate_id' => $candidate])->assertNoContent();
    $this->assertDatabaseCount('account_notices', 1);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'sample-notice-password'])->assertCreated();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $candidate = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json('candidate_id');
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $candidate])->assertNoContent();
    $this->assertDatabaseHas('account_notices', ['user_id' => $user->id, 'type' => 'account.recovery_codes_replaced']);
    $this->withCookie((string) config('session.cookie'), session()->getId());
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $candidate])->assertStatus(409);
    $this->assertDatabaseCount('account_notices', 2);
});
