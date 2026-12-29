<?php

use App\Auth\PasswordLifecycle;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

it('preserves existing accounts and only applies explicit password-lifecycle policy', function (): void {
    $user = User::factory()->create();
    $lifecycle = app(PasswordLifecycle::class);
    expect($lifecycle->reason($user))->toBeNull();
    $user->forceFill(['password_changed_at' => now()->subDays(100)])->save();
    config(['auth.password_lifecycle.expiry_days' => 30]);
    expect($lifecycle->reason($user))->toBeNull();
    DB::table('portal_authentication_settings')->where('id', 1)->update(['password_expiry_days' => 30]);
    config(['auth.password_lifecycle.expiry_days' => null]);
    expect($lifecycle->reason($user->fresh()))->toBe('expired');
    $user->forceFill(['password_changed_at' => now()->subDays(29)])->save();
    expect($lifecycle->reason($user->fresh()))->toBeNull();
    $this->travel(1)->days();
    expect($lifecycle->reason($user->fresh()))->toBe('expired');
    $user->forceFill(['password_changed_at' => null])->save();
    expect($lifecycle->reason($user->fresh()))->toBeNull();
});

it('requires a marked temporary local credential but exempts identities without a local password', function (): void {
    $user = User::factory()->create();
    $user->forceFill(['password_change_required' => true])->save();
    expect(app(PasswordLifecycle::class)->reason($user->fresh()))->toBe('first_login');
    DB::table('users')->where('id', $user->id)->update(['password' => '']);
    expect(app(PasswordLifecycle::class)->reason($user->fresh()))->toBeNull();
});

it('gates temporary password accounts before mandatory enrollment and releases only the next authorized step', function (): void {
    setForceMfaFixture(true);
    $user = User::factory()->create(['password' => Hash::make('temporary-password-test')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $user->forceFill(['password_change_required' => true])->save();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'temporary-password-test'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'password_change_required')->assertJsonPath('password_change_reason', 'first_login')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
    $this->getJson('/api/v1/account/profile')->assertForbidden();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'temporary-password-test'])->assertForbidden();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(423);
    $payload = ['current_password' => 'temporary-password-test', 'password' => 'replacement-password-test', 'password_confirmation' => 'replacement-password-test'];
    $this->patchJson('/api/v1/auth/user/required-password', [...$payload, 'current_password' => 'incorrect'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
    expect($user->fresh()->password_change_required)->toBeTrue();
    $this->patchJson('/api/v1/auth/user/required-password', [...$payload, 'password_confirmation' => 'different-password-test'])->assertUnprocessable();
    $this->patchJson('/api/v1/auth/user/required-password', $payload)->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');
    expect($user->fresh()->password_change_required)->toBeFalse();
    expect($user->fresh()->passwordChangedAt())->not->toBeNull();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
});

it('forces only an expired local credential and returns to permitted access when MFA policy is off', function (): void {
    setForceMfaFixture(false);
    DB::table('portal_authentication_settings')->where('id', 1)->update(['password_expiry_days' => 30]);
    $user = User::factory()->create(['password' => Hash::make('expired-password-test')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $user->forceFill(['password_changed_at' => now()->subDays(31)])->save();
    Password::broker()->createToken($user);
    DB::table('sessions')->insert(['id' => 'other-expired-device', 'user_id' => $user->id, 'payload' => base64_encode(serialize([])), 'last_activity' => now()->timestamp]);
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'expired-password-test'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'password_change_required')->assertJsonPath('password_change_reason', 'expired')->assertJsonPath('capabilities', []);
    $this->patchJson('/api/v1/auth/user/required-password', ['current_password' => 'expired-password-test', 'password' => 'replacement-password-test', 'password_confirmation' => 'replacement-password-test'])->assertNoContent();
    $this->assertDatabaseMissing('sessions', ['id' => 'other-expired-device']);
    $this->assertDatabaseMissing('password_reset_tokens', ['email' => $user->email]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/access')->assertOk();
    $this->patchJson('/api/v1/auth/user/required-password', ['current_password' => 'replacement-password-test', 'password' => 'another-password-test', 'password_confirmation' => 'another-password-test'])->assertForbidden();
});

it('does not allow a guest or an unverified account to use the restricted password endpoint', function (): void {
    $payload = ['current_password' => 'temporary-password-test', 'password' => 'replacement-password-test', 'password_confirmation' => 'replacement-password-test'];
    $this->patchJson('/api/v1/auth/user/required-password', $payload)->assertUnauthorized();
    $user = User::factory()->unverified()->create(['password' => Hash::make('temporary-password-test')]);
    $user->forceFill(['password_change_required' => true])->save();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'temporary-password-test'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'verification_required');
    $this->patchJson('/api/v1/auth/user/required-password', $payload)->assertForbidden();
    expect($user->fresh()->password_change_required)->toBeTrue();
});

it('does not bypass an enrolled factor on the way to required password changes', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('temporary-password-test')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $user->forceFill([
        'password_change_required' => true,
        'two_factor_secret' => encrypt(app(Google2FA::class)->generateSecretKey()),
        'two_factor_confirmed_at' => now(),
        'two_factor_recovery_codes' => encrypt(json_encode(['synthetic-existing-code'], JSON_THROW_ON_ERROR)),
    ])->save();
    $payload = ['current_password' => 'temporary-password-test', 'password' => 'replacement-password-test', 'password_confirmation' => 'replacement-password-test'];
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'temporary-password-test'])->assertExactJson(['two_factor' => true]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'two_factor_challenge');
    $this->patchJson('/api/v1/auth/user/required-password', $payload)->assertUnauthorized();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => app(Google2FA::class)->getCurrentOtp(decrypt($user->two_factor_secret))])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'password_change_required');
    $this->patchJson('/api/v1/auth/user/required-password', $payload)->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    expect($user->fresh()->two_factor_confirmed_at)->not->toBeNull();
    expect($user->fresh()->recoveryCodes())->toBe(['synthetic-existing-code']);
});

it('invalidates stale credential proof while preserving required change after another credential update', function (): void {
    $user = User::factory()->create(['password' => Hash::make('temporary-password-test')]);
    $user->forceFill(['password_change_required' => true])->save();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'temporary-password-test'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'password_change_required');
    $oldProof = app(PortalSession::class)->credentialFingerprint($user);
    $user->forceFill(['password' => Hash::make('other-temporary-password')])->save();
    $this->withSession(['portal.credential_proof' => $oldProof])->actingAs($user->fresh(), 'web');
    $this->patchJson('/api/v1/auth/user/required-password', [
        'current_password' => 'other-temporary-password',
        'password' => 'replacement-password-test',
        'password_confirmation' => 'replacement-password-test',
    ])->assertUnauthorized();
    expect($user->fresh()->password_change_required)->toBeTrue();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
});
