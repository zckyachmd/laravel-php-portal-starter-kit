<?php

use App\Inbox\AccountInbox;
use App\Inbox\AccountNoticeType;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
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
    $inbox = app(AccountInbox::class);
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
        app(AccountInbox::class)->record($user, AccountNoticeType::PasswordChanged);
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
