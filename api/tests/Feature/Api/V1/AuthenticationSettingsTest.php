<?php

use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Settings\AuthenticationSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

function settingsActor(bool $manage = true, bool $view = true, bool $enrolled = true): User
{
    $user = User::factory()->create(['password' => Hash::make('policy-test-password')]);
    $user->givePermissionTo(Permission::findOrCreate(PortalSession::ENTRY_PERMISSION, 'web'));
    if ($view) {
        $user->givePermissionTo(Permission::findByName(AuthenticationSettings::VIEW, 'web'));
    }
    if ($manage) {
        $user->givePermissionTo(Permission::findByName(AuthenticationSettings::MANAGE, 'web'));
    }
    if ($enrolled) {
        $user->forceFill([
            'two_factor_secret' => encrypt(app(Google2FA::class)->generateSecretKey()),
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => encrypt(json_encode(['synthetic-recovery-code'], JSON_THROW_ON_ERROR)),
            'two_factor_recovery_code_total' => 1,
        ])->save();
    }

    return $user;
}

it('defaults off, does not infer view or manage from console entry, and exposes no cacheable policy', function (): void {
    $path = '/api/v1/settings/authentication';
    $this->getJson($path)->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    expect(config('portal.mfa_required'))->toBeFalse();
    expect(app(AuthenticationSettings::class)->current())->toBe(['force_mfa' => false, 'version' => 1]);
    $user = settingsActor(manage: true, view: false);
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    app(PortalSession::class)->recordFactorProof(request(), $user);
    $this->getJson($path)->assertForbidden();
    $this->patchJson($path, ['force_mfa' => false, 'version' => 1])->assertForbidden();
    $this->patchJson($path, [])->assertForbidden();
    $user->givePermissionTo(AuthenticationSettings::VIEW);
    $user->revokePermissionTo(AuthenticationSettings::MANAGE);
    $user->refresh();
    $this->getJson($path)->assertOk()->assertJsonPath('force_mfa', false)->assertJsonPath('version', 1)->assertJsonPath('rules', [])->assertJsonPath('teams_mode', ProductProfile::teamsMode()->value)->assertHeader('Cache-Control', 'no-store, private');
    $this->patchJson($path, ['force_mfa' => false, 'version' => 1])->assertForbidden();
});

it('requires real fresh native confirmation, exact version, and preserves factors and immutable audit evidence', function (): void {
    setForceMfaFixture(true);
    $path = '/api/v1/settings/authentication';
    $user = settingsActor();
    $oldSecret = $user->two_factor_secret;
    $oldCodes = $user->two_factor_recovery_codes;
    $login = ['identifier' => $user->email, 'password' => 'policy-test-password'];
    $this->postJson('/api/v1/auth/login', $login)->assertOk()->assertJsonPath('two_factor', true);
    $otp = app(Google2FA::class)->getCurrentOtp(decrypt($oldSecret));
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => $otp])->assertNoContent();
    $this->patchJson($path, ['force_mfa' => false, 'version' => 1])->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'wrong'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'policy-test-password'])->assertCreated();
    $this->patchJson($path, ['force_mfa' => 'false', 'version' => 1])->assertUnprocessable();
    $this->patchJson($path, ['force_mfa' => false, 'version' => '1'])->assertUnprocessable();
    $this->patchJson($path, ['force_mfa' => false, 'version' => 2])->assertStatus(409);
    $this->patchJson($path, ['force_mfa' => false, 'version' => 1])->assertOk()->assertJsonPath('force_mfa', false)->assertJsonPath('version', 2)->assertJsonPath('rules', [])->assertJsonPath('teams_mode', ProductProfile::teamsMode()->value)->assertSessionMissing('auth.password_confirmed_at');
    expect($user->fresh()->two_factor_secret)->toBe($oldSecret)
        ->and($user->fresh()->two_factor_recovery_codes)->toBe($oldCodes)
        ->and($user->fresh()->two_factor_confirmed_at)->not->toBeNull();
    $evidence = DB::table('activity_log')->where('log_name', 'settings_runtime')->where('revision_domain', 'authentication')->where('causer_id', $user->id)->where('revision', 2)->sole();
    expect(json_decode($evidence->attribute_changes, true)['settings.force_mfa'])->toBe(['before' => 'Enabled', 'after' => 'Disabled']);
    expect(DB::table('activity_log')->where('log_name', 'settings_runtime')->where('revision_domain', 'authentication')->count())->toBe(1);
    $this->patchJson($path, ['force_mfa' => true, 'version' => 2])->assertStatus(423);

    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', $login)->assertOk()->assertJsonPath('two_factor', true);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'two_factor_challenge')->assertJsonPath('mfa_required', false);
});

it('applies persisted enforcement on the next server check and does not auto-grant existing users', function (): void {
    setForceMfaFixture(false);
    $actor = settingsActor(enrolled: false);
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'policy-test-password'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'policy-test-password'])->assertCreated();
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => true, 'version' => 1])->assertOk()->assertJsonPath('force_mfa', true)->assertJsonPath('version', 2)->assertJsonPath('rules', [])->assertJsonPath('teams_mode', ProductProfile::teamsMode()->value);
    config(['portal.mfa_required' => false]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('mfa_required', true)->assertJsonPath('state', 'mfa_enrollment_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/settings/authentication')->assertForbidden();
    expect($actor->fresh()->two_factor_secret)->toBeNull();
});

it('expires proof after five minutes and rejects future proof timestamps', function (): void {
    setForceMfaFixture(false);
    $actor = settingsActor(enrolled: false);
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'policy-test-password'])->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'policy-test-password'])->assertCreated();
    $this->travel(5)->minutes();
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => true, 'version' => 1])->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp + 1])->patchJson('/api/v1/settings/authentication', ['force_mfa' => true, 'version' => 1])->assertStatus(423);
    expect(DB::table('activity_log')->where('log_name', 'settings_runtime')->where('revision_domain', 'authentication')->count())->toBe(0);
});

it('fails closed if the persisted policy singleton is missing', function (): void {
    DB::table('settings')->where('group', 'authentication')->delete();
    $this->getJson('/api/v1/auth/session')->assertStatus(503)->assertHeader('Cache-Control', 'no-store, private');
});

it('keeps the persisted canonical policy independent of later deployment config changes', function (): void {
    $user = User::factory()->create();
    expect(Schema::hasTable('portal_authentication_settings'))->toBeFalse()
        ->and(Schema::hasTable('portal_authentication_settings_legacy'))->toBeFalse();
    config(['portal.mfa_required' => true]);
    expect(app(AuthenticationSettings::class)->current())->toBe(['force_mfa' => false, 'version' => 1]);
    setForceMfaFixture(true);
    config(['portal.mfa_required' => false]);
    expect(app(AuthenticationSettings::class)->current()['force_mfa'])->toBeTrue();
    expect($user->getAllPermissions()->isEmpty())->toBeTrue();
});
