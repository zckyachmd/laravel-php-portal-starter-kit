<?php

use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AdmissionSettings;
use App\Settings\AuthenticationSettings;
use App\Settings\OperationsSettings;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function runtimeActor(array $permissions = []): User
{
    $user = User::factory()->create(['password' => Hash::make('runtime-settings-test-password')]);
    $user->givePermissionTo(['admin.console.enter', ...$permissions]);

    return $user;
}

function runtimeProof(User $user): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user), 'auth.password_confirmed_at' => now()->timestamp];
}

it('uses one typed runtime authority without retained snapshots; changed environment cannot override it', function (): void {
    $settings = app(RuntimeSettings::class);
    expect($settings->read(AuthenticationSettings::class)->force_mfa)->toBeFalse();
    expect(Schema::hasTable('portal_authentication_settings'))->toBeFalse();
    expect(Schema::hasTable('portal_application_settings'))->toBeFalse();
    expect(Schema::hasTable('portal_authentication_settings_legacy'))->toBeFalse()->and(Schema::hasTable('portal_application_settings_legacy'))->toBeFalse();
    config(['portal.mfa_required' => true, 'portal.registration_enabled' => false, 'operations.analytics_enabled' => true]);
    expect($settings->read(AuthenticationSettings::class)->force_mfa)->toBeFalse();
    expect($settings->read(AdmissionSettings::class)->registration_enabled)->toBeTrue();
    expect($settings->read(OperationsSettings::class)->analytics_enabled)->toBeFalse();
    DB::table('settings')->where('group', 'authentication')->where('name', 'force_mfa')->update(['payload' => '"false"']);
    $this->getJson('/api/v1/auth/session')->assertStatus(503);
});

it('changes password age and username sign-in with shared auth admission CAS and preserves email fallback', function (): void {
    $actor = runtimeActor(['settings.authentication.view', 'settings.authentication.manage', 'settings.access.view', 'settings.access.manage']);
    $this->actingAs($actor, 'web')->withSession(runtimeProof($actor));
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1, 'password_expiry_days' => 45, 'allow_username_sign_in' => false])->assertOk()->assertJsonPath('version', 2)->assertJsonPath('password_expiry_days', 45)->assertJsonPath('allow_username_sign_in', false);
    $this->withSession(runtimeProof($actor));
    $this->patchJson('/api/v1/settings/access-registration', ['registration_enabled' => false, 'forgot_password_enabled' => true, 'reset_email_enabled' => true, 'invitation_enabled' => true, 'version' => 1])->assertConflict();
    $this->getJson('/api/v1/auth/options')->assertJsonPath('allow_username_sign_in', false);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->username, 'password' => 'runtime-settings-test-password'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'runtime-settings-test-password'])->assertOk();
    $this->withSession(runtimeProof($actor));
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 2, 'password_expiry_days' => null])->assertOk()->assertJsonPath('password_expiry_days', null)->assertJsonPath('version', 3);
    expect(DB::table('activity_log')->where('log_name', 'settings_runtime')->count())->toBe(2);
});

it('preserves existing usernames and applies bounded presets only to new explicit edits', function (): void {
    $actor = runtimeActor(['settings.authentication.view', 'settings.authentication.manage']);
    $this->actingAs($actor, 'web')->withSession(runtimeProof($actor));
    $path = '/api/v1/settings/authentication';
    $payload = ['force_mfa' => false, 'version' => 1];
    $this->patchJson($path, [...$payload, 'username_pattern' => 'alphanumeric', 'username_min_length' => 5, 'username_max_length' => 10])->assertOk()->assertJsonPath('version', 2)->assertJsonPath('username_pattern', 'alphanumeric')->assertJsonPath('username_allowed_separators', []);
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('username_policy.username_min_length', 5);
    $identity = ['name' => $actor->name, 'username' => $actor->username, 'email' => $actor->email];
    $this->patchJson('/api/v1/account/profile', $identity)->assertOk()->assertJsonPath('username', $actor->username);
    $this->patchJson('/api/v1/account/profile', [...$identity, 'username' => 'user-new'])->assertUnprocessable()->assertJsonValidationErrors('username');
    $this->patchJson('/api/v1/account/profile', [...$identity, 'username' => 'sampleabc'])->assertOk()->assertJsonPath('username', 'sampleabc');
    $actor->refresh();
    $this->withSession(runtimeProof($actor));
    $this->patchJson($path, [...$payload, 'version' => 2, 'username_pattern' => 'custom', 'username_allowed_separators' => ['dot']])->assertOk()->assertJsonPath('version', 3)->assertJsonPath('username_allowed_separators', ['dot']);
    $this->patchJson('/api/v1/account/profile', [...$identity, 'username' => 'sample_abc'])->assertUnprocessable()->assertJsonValidationErrors('username');
    $this->patchJson('/api/v1/account/profile', [...$identity, 'username' => 'sample.abc'])->assertOk()->assertJsonPath('username', 'sample.abc');
    $this->withSession(runtimeProof($actor));
    $this->patchJson($path, [...$payload, 'version' => 3, 'allow_username_edit' => false])->assertOk()->assertJsonPath('version', 4);
    $this->patchJson('/api/v1/account/profile', [...$identity, 'username' => 'secondabc'])->assertForbidden();
    expect($actor->fresh()->username)->toBe('sample.abc');
    expect(app(RuntimeSettings::class)->read(AuthenticationSettings::class)->allow_username_edit)->toBeFalse();
    $this->getJson('/api/v1/application')->assertJsonMissingPath('allow_username_edit');
});

it('rejects unavailable passkey enabling and rejects disabling an active account sole factor', function (): void {
    $actor = runtimeActor(['settings.authentication.view', 'settings.authentication.manage']);
    $this->actingAs($actor, 'web')->withSession(runtimeProof($actor));
    config(['portal.passkeys_capable' => false]);
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1, 'passkeys_enabled' => true])->assertUnprocessable();
    setRuntimeFixture('authentication', ['passkeys_enabled' => true]);
    $member = User::factory()->create();
    $member->forceFill(['passkey_factor_required' => true])->save();
    $member->passkeys()->create(['name' => 'Synthetic enrolled factor', 'credential_id' => Str::random(32), 'credential' => []]);
    $this->withSession(runtimeProof($actor));
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1, 'passkeys_enabled' => false])->assertConflict();
    expect(app(RuntimeSettings::class)->read(AuthenticationSettings::class)->passkeys_enabled)->toBeTrue();
    $this->getJson('/api/v1/auth/options')->assertJsonPath('passkeys_enabled', false);
    $this->getJson('/api/v1/settings/authentication')->assertJsonPath('passkeys_enabled', true)->assertJsonPath('passkeys_capable', false);
    $member->forceFill(['passkey_factor_required' => false])->save();
    $this->withSession(runtimeProof($actor));
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1, 'passkeys_enabled' => false])->assertOk()->assertJsonPath('passkeys_enabled', false);
});

it('gates operations policies independently and never extends an existing export deadline', function (): void {
    $actor = runtimeActor(['settings.operations.view']);
    $this->actingAs($actor, 'web')->withSession(runtimeProof($actor));
    $path = '/api/v1/settings/operations';
    $defaults = $this->getJson($path)->assertOk()->json();
    $payload = Arr::except($defaults, ['exports_capable', 'exports_available']);
    $this->patchJson($path, $payload)->assertForbidden();
    $this->patchJson($path, [])->assertForbidden();
    $actor->givePermissionTo('settings.operations.manage');
    $actor->refresh();
    auth()->forgetGuards();
    $this->actingAs($actor, 'web')->withSession(runtimeProof($actor));
    $id = (string) Str::uuid7();
    DB::table('operation_exports')->insert(['id' => $id, 'actor_user_id' => $actor->getKey(), 'projection' => 'audit', 'workspace_team_id' => null, 'scope_key' => 'app', 'state' => 'ready', 'encrypted_filters' => 'fixture', 'encrypted_csv' => 'fixture', 'row_count' => 1, 'expires_at' => now()->addHours(24), 'created_at' => now(), 'updated_at' => now()]);
    $this->patchJson($path, [...$payload, 'analytics_enabled' => true, 'analytics_retention_days' => 21, 'export_expiry_hours' => 2])->assertOk()->assertJsonPath('version', 2)->assertJsonPath('analytics_enabled', true);
    $deadline = DB::table('operation_exports')->where('id', $id)->value('expires_at');
    expect(CarbonImmutable::parse($deadline)->lessThanOrEqualTo(now()->addHours(2)))->toBeTrue();
    $this->withSession(runtimeProof($actor));
    $this->patchJson($path, [...$payload, 'version' => 2, 'export_expiry_hours' => 24, 'exports_enabled' => false])->assertOk()->assertJsonPath('exports_available', false);
    expect(DB::table('operation_exports')->where('id', $id)->value('expires_at'))->toBe($deadline);
    expect(DB::table('activity_log')->where('log_name', 'settings_runtime')->count())->toBe(2);
});

it('requires configured password criteria for newly set credentials while existing password sign-in remains valid', function (): void {
    Notification::fake();
    $actor = runtimeActor(['settings.authentication.view', 'settings.authentication.manage']);
    $this->actingAs($actor, 'web')->withSession(runtimeProof($actor));
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1, 'password_min_length' => 16, 'password_require_uppercase' => true, 'password_require_lowercase' => true, 'password_require_digit' => true, 'password_require_symbol' => true])->assertOk()->assertJsonPath('version', 2)->assertJsonPath('password_min_length', 16);
    $this->getJson('/api/v1/auth/options')->assertJsonPath('password_policy.password_min_length', 16)->assertJsonPath('password_policy.password_require_symbol', true);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'runtime-settings-test-password'])->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $register = ['name' => 'New Password Fixture', 'email' => 'new-password-fixture@example.test', 'password' => 'longlowercaseonly', 'password_confirmation' => 'longlowercaseonly'];
    $this->postJson('/api/v1/auth/register', $register)->assertUnprocessable()->assertJsonValidationErrors('password');
    $this->postJson('/api/v1/auth/register', [...$register, 'password' => 'Fixture-Password-123', 'password_confirmation' => 'Fixture-Password-123'])->assertCreated();
});
