<?php

use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

function securityFixture(): User
{
    $user = User::factory()->create(['password' => Hash::make('original-password-test')]);
    $user->forceFill([
        'two_factor_secret' => encrypt(app(Google2FA::class)->generateSecretKey()),
        'two_factor_confirmed_at' => now(),
        'two_factor_recovery_codes' => encrypt(json_encode(['original-code-a', 'original-code-b'], JSON_THROW_ON_ERROR)),
    ])->save();
    $user->givePermissionTo(Permission::create(['name' => 'admin.console.enter', 'guard_name' => 'web']));

    return $user;
}

it('rotates recovery codes only after fresh proof, with old codes invalid and last factor retained', function (): void {
    $user = securityFixture();
    $login = ['identifier' => $user->email, 'password' => 'original-password-test'];
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-a'])->assertNoContent();
    $this->getJson('/api/v1/account/security')->assertExactJson(['totp_enabled' => true, 'totp_recovery_pending' => false, 'password_enabled' => true]);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertForbidden();
    $codes = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->assertJsonCount(8)
        ->assertHeader('Cache-Control', 'no-store, private')->json();
    expect($codes)->not->toContain('original-code-b');
    expect($user->fresh()->recoveryCodes())->toBe($codes);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(409);
    expect($user->fresh()->two_factor_confirmed_at)->not->toBeNull();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-b'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => $codes[0]])->assertNoContent();
    $this->getJson('/api/v1/access')->assertOk();
});

it('changes the current password, revokes other sessions and reset tokens, preserves current MFA and rejects stale credential proofs', function (): void {
    $user = securityFixture();
    $other = User::factory()->create();
    $oldFingerprint = app(PortalSession::class)->credentialFingerprint($user);
    Password::broker()->createToken($user);
    foreach ([['other-browser', $user->id], ['unrelated-browser', $other->id]] as [$id, $owner]) {
        DB::table('sessions')->insert([
            'id' => $id, 'user_id' => $owner, 'payload' => base64_encode(serialize([])),
            'last_activity' => now()->timestamp,
        ]);
    }
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-a'])->assertNoContent();
    $new = ['current_password' => 'original-password-test', 'password' => 'replacement-password-test', 'password_confirmation' => 'replacement-password-test'];
    $this->patchJson('/api/v1/account/password', [...$new, 'current_password' => 'incorrect'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'original-password-test'])->assertCreated();
    $this->patchJson('/api/v1/account/password', $new)->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');
    expect(Hash::check('replacement-password-test', $user->fresh()->getAuthPassword()))->toBeTrue();
    expect($user->fresh()->two_factor_confirmed_at)->not->toBeNull();
    $this->assertDatabaseMissing('sessions', ['id' => 'other-browser']);
    $this->assertDatabaseHas('sessions', ['id' => 'unrelated-browser']);
    $this->assertDatabaseMissing('password_reset_tokens', ['email' => $user->email]);
    $this->getJson('/api/v1/access')->assertOk();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertStatus(423);

    // A stale session read from before the update cannot preserve privilege.
    $this->withSession(['portal.credential_proof' => $oldFingerprint])->actingAs($user->fresh(), 'web');
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'replacement-password-test'])->assertExactJson(['two_factor' => true]);
    $this->getJson('/api/v1/access')->assertUnauthorized();
});
