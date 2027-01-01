<?php

use App\Models\User;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(true);
});

function securityFixture(): User
{
    $user = User::factory()->create(['password' => Hash::make('original-password-test')]);
    $user->forceFill([
        'two_factor_secret' => encrypt(app(Google2FA::class)->generateSecretKey()),
        'two_factor_confirmed_at' => now(),
        'two_factor_recovery_codes' => encrypt(json_encode(['original-code-a', 'original-code-b'], JSON_THROW_ON_ERROR)),
    ])->save();
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));

    return $user;
}

it('stages recovery codes after fresh proof and rotates only on finish, retaining the last factor', function (): void {
    $user = securityFixture();
    $login = ['identifier' => $user->email, 'password' => 'original-password-test'];
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-a'])->assertOk()->assertExactJson(['remaining' => 1, 'total' => 2]);
    $this->getJson('/api/v1/account/security')->assertExactJson(['totp_enabled' => true, 'totp_recovery_pending' => false, 'password_enabled' => true, 'passkey_factor_required' => false, 'can_convert_passkey_purpose' => false, 'can_disable_totp' => false, 'totp_disable_requires_passkey_confirmation' => false, 'recovery_codes_remaining' => 1, 'recovery_codes_total' => 2]);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertForbidden();
    $beforeSession = session()->getId();
    $beforeToken = session()->token();
    $candidate = $this->withCredentials()->withCookie((string) config('session.cookie'), $beforeSession)->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->assertJsonCount(8, 'codes')
        ->assertHeader('Cache-Control', 'no-store, private')->json();
    $codes = $candidate['codes'];
    expect($codes)->not->toContain('original-code-b');
    expect($user->fresh()->recoveryCodes())->toBe(['original-code-b']);
    expect(session()->getId())->toBe($beforeSession);
    expect(session()->token())->toBe($beforeToken);
    $this->getJson('/api/v1/account/security')->assertJsonPath('recovery_codes_remaining', 1);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $candidate['candidate_id']])->assertNoContent();
    expect(session()->getId())->not->toBe($beforeSession);
    expect(session()->token())->not->toBe($beforeToken);
    $this->withCookie((string) config('session.cookie'), session()->getId())->getJson('/api/v1/access')->assertOk();
    expect($user->fresh()->recoveryCodes())->toBe($codes);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $candidate['candidate_id']])->assertStatus(409);
    $this->getJson('/api/v1/account/security')->assertJsonPath('recovery_codes_remaining', 8)->assertJsonPath('recovery_codes_total', 8);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(409);
    expect($user->fresh()->two_factor_confirmed_at)->not->toBeNull();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-b'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => $codes[0]])->assertOk()->assertExactJson(['remaining' => 7, 'total' => 8]);
    $this->getJson('/api/v1/account/security')->assertJsonPath('recovery_codes_remaining', 7)->assertJsonPath('recovery_codes_total', 8);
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
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-a'])->assertOk()->assertExactJson(['remaining' => 1, 'total' => 2]);
    $new = ['current_password' => 'original-password-test', 'password' => 'replacement-password-test', 'password_confirmation' => 'replacement-password-test'];
    $this->patchJson('/api/v1/account/password', [...$new, 'current_password' => 'incorrect'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'original-password-test'])->assertCreated();
    $beforeSession = session()->getId();
    $beforeToken = session()->token();
    $this->patchJson('/api/v1/account/password', $new)->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');
    expect(session()->getId())->not->toBe($beforeSession);
    expect(session()->token())->not->toBe($beforeToken);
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

it('allows optional TOTP removal while retaining the current rotated session and revoking old sessions', function (): void {
    setForceMfaFixture(false);
    setRuntimeFixture('authentication', ['passkeys_enabled' => false]);
    config(['portal.passkeys_capable' => false]);
    $user = securityFixture();
    $login = ['identifier' => $user->email, 'password' => 'original-password-test'];
    DB::table('sessions')->insert([
        'id' => 'optional-totp-other-browser',
        'user_id' => $user->getKey(),
        'payload' => base64_encode('{}'),
        'last_activity' => now()->timestamp,
    ]);
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-a'])->assertOk();
    $this->getJson('/api/v1/account/security')->assertJsonPath('can_disable_totp', true)->assertJsonPath('totp_disable_requires_passkey_confirmation', false);
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'incorrect'])->assertUnprocessable();
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $beforeSession = session()->getId();
    $beforeToken = session()->token();
    $oldProof = app(PortalSession::class)->credentialFingerprint($user->fresh());
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertNoContent();
    expect(session()->getId())->not->toBe($beforeSession);
    expect(session()->token())->not->toBe($beforeToken);
    expect(session()->has('portal.factor_proof'))->toBeFalse();
    expect(session()->has('auth.password_confirmed_at'))->toBeFalse();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/access')->assertOk();
    $this->assertDatabaseMissing('sessions', ['id' => 'optional-totp-other-browser']);
    expect($user->fresh()->two_factor_secret)->toBeNull()
        ->and($user->fresh()->two_factor_recovery_codes)->toBeNull()
        ->and($user->fresh()->auth_security_version)->toBe(1);
    $this->getJson('/api/v1/account/security')->assertJsonPath('can_disable_totp', false)->assertJsonPath('recovery_codes_remaining', null)->assertJsonPath('recovery_codes_total', null);
    $this->withSession(['portal.credential_proof' => $oldProof])->actingAs($user->fresh(), 'web');
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-b'])->assertUnauthorized();
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => false]);
    $this->getJson('/api/v1/access')->assertOk();
});

it('does not remove the last authenticator when MFA is required or no password sign-in remains', function (): void {
    setForceMfaFixture(true);
    setRuntimeFixture('authentication', ['passkeys_enabled' => false]);
    config(['portal.passkeys_capable' => false]);
    $user = securityFixture();
    expect(app(PortalSession::class)->canDisableTotp($user))->toBeFalse();
    setForceMfaFixture(false);
    DB::table('users')->where('id', $user->getKey())->update(['password' => '']);
    expect(app(PortalSession::class)->canDisableTotp($user->fresh()))->toBeFalse();
});

it('shows unused code counts without guessing a legacy total or exposing code values', function (): void {
    $user = securityFixture();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertOk();
    $otp = app(Google2FA::class)->getCurrentOtp(decrypt($user->two_factor_secret));
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => $otp])->assertNoContent();
    $this->getJson('/api/v1/account/security')->assertJsonPath('recovery_codes_remaining', 2)
        ->assertJsonPath('recovery_codes_total', null)->assertDontSee('original-code-a');
    $user->forceFill(['two_factor_recovery_codes' => encrypt('[]'), 'two_factor_recovery_code_total' => 2])->save();
    $this->getJson('/api/v1/account/security')->assertJsonPath('recovery_codes_remaining', 0)
        ->assertJsonPath('recovery_codes_total', 2);
    $user->forceFill(['two_factor_recovery_codes' => 'legacy-unreadable-ciphertext'])->save();
    $this->getJson('/api/v1/account/security')->assertJsonPath('recovery_codes_remaining', null)
        ->assertJsonPath('recovery_codes_total', null);
});

it('cancels only the pending replacement and keeps existing codes usable', function (): void {
    $user = securityFixture();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => app(Google2FA::class)->getCurrentOtp(decrypt($user->two_factor_secret))])->assertNoContent();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'original-password-test'])->assertCreated();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $draft = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json();
    $encrypted = DB::table('pending_recovery_rotations')->where('user_id', $user->id)->value('encrypted_codes');
    expect($encrypted)->toBeString()->not->toContain($draft['codes'][0]);
    expect($user->fresh()->recoveryCodes())->toBe(['original-code-a', 'original-code-b']);
    expect(session()->has('auth.password_confirmed_at'))->toBeFalse();
    $this->deleteJson('/api/v1/auth/user/two-factor-recovery-codes/pending', ['candidate_id' => $draft['candidate_id']])->assertNoContent();
    $this->assertDatabaseMissing('pending_recovery_rotations', ['user_id' => $user->id]);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $draft['candidate_id']])->assertStatus(409);
    expect($user->fresh()->recoveryCodes())->toBe(['original-code-a', 'original-code-b']);
});

it('rejects expired replacement and prunes its encrypted draft without changing the active set', function (): void {
    $user = securityFixture();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => app(Google2FA::class)->getCurrentOtp(decrypt($user->two_factor_secret))])->assertNoContent();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'original-password-test'])->assertCreated();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $draft = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json();
    $this->travel(5)->minutes();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $draft['candidate_id']])->assertStatus(409);
    expect(app(RecoveryCodeRotation::class)->pruneExpired())->toBe(1);
    expect($user->fresh()->recoveryCodes())->toBe(['original-code-a', 'original-code-b']);
    $this->assertDatabaseMissing('pending_recovery_rotations', ['user_id' => $user->id]);
});

it('does not let a previous candidate finish or cancel a newly intended set or cross session boundaries', function (): void {
    $user = securityFixture();
    $login = ['identifier' => $user->email, 'password' => 'original-password-test'];
    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-a'])->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $first = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json();
    // Same authorized login state, different session ID: no continuation grant.
    session()->migrate(true);
    $this->withCookie((string) config('session.cookie'), session()->getId());
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $first['candidate_id']])->assertStatus(409);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $second = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json();
    expect($second['candidate_id'])->not->toBe($first['candidate_id']);
    $this->deleteJson('/api/v1/auth/user/two-factor-recovery-codes/pending', ['candidate_id' => $first['candidate_id']])->assertStatus(409);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $first['candidate_id']])->assertStatus(409);
    expect($user->fresh()->recoveryCodes())->toBe(['original-code-b']);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $second['candidate_id']])->assertNoContent();
    expect($user->fresh()->recoveryCodes())->toBe($second['codes']);
});

it('invalidates pending codes when the verified authenticator or password changes', function (): void {
    $user = securityFixture();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => app(Google2FA::class)->getCurrentOtp(decrypt($user->two_factor_secret))])->assertNoContent();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'original-password-test'])->assertCreated();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $draft = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json();
    $this->patchJson('/api/v1/account/password', ['current_password' => 'original-password-test', 'password' => 'replacement-password-test', 'password_confirmation' => 'replacement-password-test'])->assertNoContent();
    $this->assertDatabaseMissing('pending_recovery_rotations', ['user_id' => $user->id]);
    $this->withCookie((string) config('session.cookie'), session()->getId())->postJson('/api/v1/auth/user/two-factor-recovery-codes/finish', ['candidate_id' => $draft['candidate_id']])->assertStatus(409);
    expect($user->fresh()->recoveryCodes())->toBe(['original-code-a', 'original-code-b']);
});

it('prevents a revoked database session from activating its own pending replacement', function (): void {
    config(['session.driver' => 'database']);
    app('session')->forgetDrivers();
    app()->forgetInstance('session.store');
    $user = securityFixture();
    $login = ['identifier' => $user->email, 'password' => 'original-password-test'];
    $cookieName = (string) config('session.cookie');
    $response = $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->withCredentials()->withCookie($cookieName, $response->getCookie($cookieName)->getValue());
    $response = $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'original-code-a'])->assertOk();
    $this->withCookie($cookieName, $response->getCookie($cookieName)->getValue());
    $response = $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $originalSession = $response->getCookie($cookieName)->getValue();
    $this->assertDatabaseHas('sessions', ['id' => $originalSession, 'user_id' => $user->id]);
    $this->withCookie($cookieName, $originalSession);
    $draft = $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json();
    $this->assertDatabaseHas('pending_recovery_rotations', ['candidate_id' => $draft['candidate_id']]);
    // Model a second authenticated device using an isolated synthetic session record.
    $second = Str::random(40);
    $row = DB::table('sessions')->where('id', $originalSession)->first();
    DB::table('sessions')->insert(['id' => $second, 'user_id' => $user->id, 'payload' => $row->payload, 'last_activity' => now()->timestamp]);
    $this->withCookie($cookieName, $second)->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $id = app(DatabaseSessions::class)->opaqueId($user, $originalSession);
    $this->deleteJson('/api/v1/account/sessions/'.$id)->assertNoContent();
    $this->assertDatabaseMissing('pending_recovery_rotations', ['candidate_id' => $draft['candidate_id']]);
    $this->assertDatabaseMissing('sessions', ['id' => $originalSession]);
    expect($user->fresh()->recoveryCodes())->toBe(['original-code-b']);
});

it('keeps recovery rotation schema separate and refuses destructive canonical rollback', function (): void {
    $user = securityFixture();
    $migration = require database_path('migrations/2027_01_01_000005_create_pending_recovery_rotations_table.php');
    $ciphertext = $user->two_factor_recovery_codes;
    expect(Schema::hasTable('pending_recovery_rotations'))->toBeTrue();
    app()->instance('env', 'local');
    try {
        expect(fn () => $migration->down())->toThrow(RuntimeException::class);
    } finally {
        app()->instance('env', 'testing');
    }
    expect($user->fresh()->two_factor_recovery_codes)->toBe($ciphertext);
});
