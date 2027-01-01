<?php

use App\Jobs\SendPortalPasswordResetLink;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Settings\AccessSettings;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use Spatie\Permission\Models\Permission;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

function accessPolicyActor(bool $manage = true, bool $view = true): User
{
    $user = User::factory()->create(['password' => Hash::make('access-test-password')]);
    $user->givePermissionTo(Permission::findOrCreate(PortalSession::ENTRY_PERMISSION, 'web'));
    if ($view) {
        $user->givePermissionTo(Permission::findByName(AccessSettings::VIEW, 'web'));
    }
    if ($manage) {
        $user->givePermissionTo(Permission::findByName(AccessSettings::MANAGE, 'web'));
    }

    return $user;
}

it('seeds the approved access bootstrap defaults without granting privileges', function (): void {
    $this->getJson('/api/v1/auth/options')->assertExactJson([
        'registration_enabled' => true,
        'forgot_password_enabled' => true,
        'reset_email_enabled' => true,
        'invitation_enabled' => true,
        'invitation_available' => true,
        'passkeys_enabled' => false,
        'allow_username_sign_in' => true,
        'password_policy' => ['password_min_length' => 8, 'password_max_bytes' => 72, 'password_require_uppercase' => false, 'password_require_lowercase' => false, 'password_require_digit' => false, 'password_require_symbol' => false],
    ]);
    expect(app(AccessSettings::class)->current()['invitation_enabled'])->toBeTrue();
    $this->assertDatabaseHas('settings_revisions', ['domain' => 'authentication', 'version' => 1]);
    $this->getJson('/api/v1/settings/access-registration')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    $user = accessPolicyActor(manage: true, view: false);
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'access-test-password'])->assertOk();
    $this->getJson('/api/v1/settings/access-registration')->assertForbidden();
    $user->givePermissionTo(AccessSettings::VIEW);
    $user->revokePermissionTo(AccessSettings::MANAGE);
    $user->refresh();
    auth()->forgetGuards();
    $this->getJson('/api/v1/settings/access-registration')->assertOk()->assertExactJson([
        'registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true, 'invitation_enabled' => true, 'version' => 1,
    ]);
    $this->patchJson('/api/v1/settings/access-registration', ['registration_enabled' => false, 'forgot_password_enabled' => false, 'reset_email_enabled' => false, 'version' => 1])->assertForbidden();
    $this->patchJson('/api/v1/settings/access-registration', [])->assertForbidden();
});

it('updates policy only after fresh proof and makes reset-off invalidate existing tokens and queued work permanently', function (): void {
    Notification::fake();
    Queue::fake();
    $actor = accessPolicyActor();
    $user = User::factory()->create();
    $token = Password::broker()->createToken($user);
    $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])->assertAccepted();
    Queue::assertPushed(SendPortalPasswordResetLink::class, fn (SendPortalPasswordResetLink $job): bool => $job->recoveryEpoch === 1);
    $path = '/api/v1/settings/access-registration';
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'access-test-password'])->assertOk();
    $off = ['registration_enabled' => false, 'forgot_password_enabled' => false, 'reset_email_enabled' => false, 'version' => 1];
    $this->patchJson($path, $off)->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'access-test-password'])->assertCreated();
    $this->patchJson($path, [...$off, 'version' => 2])->assertStatus(409);
    $this->patchJson($path, [...$off, 'reset_email_enabled' => 'false'])->assertUnprocessable();
    $this->patchJson($path, $off)->assertOk()->assertJsonPath('version', 2)->assertSessionMissing('auth.password_confirmed_at');
    $this->assertDatabaseMissing('password_reset_tokens', ['email' => $user->email]);
    $evidence = DB::table('activity_log')->where('log_name', 'settings_access')->where('causer_id', $actor->id)->where('revision', 2)->sole();
    expect(json_decode($evidence->attribute_changes, true)['settings.reset_email_enabled'])->toBe(['before' => 'Enabled', 'after' => 'Disabled']);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $reset = ['email' => $user->email, 'token' => $token, 'password' => 'new-valid-test-password', 'password_confirmation' => 'new-valid-test-password'];
    $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])->assertForbidden();
    $this->postJson('/api/v1/auth/reset-password', $reset)->assertForbidden();
    (new SendPortalPasswordResetLink($user->email, 1))->handle();
    Notification::assertNothingSent();
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'access-test-password'])->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'access-test-password'])->assertCreated();
    $this->patchJson($path, ['registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true, 'version' => 2])->assertOk()->assertJsonPath('version', 3);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/reset-password', $reset)->assertUnprocessable();
    (new SendPortalPasswordResetLink($user->email, 1))->handle();
    (new SendPortalPasswordResetLink($user->email))->handle();
    Notification::assertNothingSent();
    (new SendPortalPasswordResetLink($user->email, 3))->handle();
    Notification::assertSentTo($user, ResetPassword::class);
    $this->assertDatabaseHas('password_reset_tokens', ['email' => $user->email]);
});

it('blocks new self-service recovery independently while preserving already-issued eligible reset links', function (): void {
    Notification::fake();
    $user = User::factory()->create();
    $token = Password::broker()->createToken($user);
    setRuntimeAuthFixture(['forgot_password_enabled' => false]);
    $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])->assertForbidden();
    $this->postJson('/api/v1/auth/reset-password', ['email' => $user->email, 'token' => $token, 'password' => 'new-test-password', 'password_confirmation' => 'new-test-password'])->assertNoContent();
    expect(Hash::check('new-test-password', $user->fresh()->getAuthPassword()))->toBeTrue();
});

it('does not issue or redeem password reset for provider-only accounts and keeps issuance response generic', function (): void {
    Notification::fake();
    Queue::fake();
    $user = User::factory()->create();
    DB::table('users')->where('id', $user->id)->update(['password' => '']);
    $user->refresh();
    $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])->assertAccepted();
    $this->postJson('/api/v1/auth/forgot-password', ['email' => 'unknown@example.test'])->assertAccepted();
    (new SendPortalPasswordResetLink($user->email, 1))->handle();
    Notification::assertNothingSent();
    $token = Password::broker()->createToken($user);
    $body = ['token' => $token, 'password' => 'new-test-password', 'password_confirmation' => 'new-test-password'];
    $provider = $this->postJson('/api/v1/auth/reset-password', [...$body, 'email' => $user->email])->assertUnprocessable();
    $unknown = $this->postJson('/api/v1/auth/reset-password', [...$body, 'email' => 'unknown@example.test'])->assertUnprocessable();
    expect($provider->json())->toBe($unknown->json());
    expect($user->fresh()->getAuthPassword())->toBe('');
});

it('versions invitation policy independently without reviving prior eligibility', function (): void {
    $actor = accessPolicyActor();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $flags = ['registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true];
    $path = '/api/v1/settings/access-registration';
    $this->patchJson($path, [...$flags, 'invitation_enabled' => false, 'version' => 1])->assertOk()->assertJsonPath('invitation_enabled', false)->assertJsonPath('version', 2);
    $this->assertDatabaseHas('settings_revisions', ['domain' => 'authentication', 'invitation_epoch' => 2, 'recovery_epoch' => 1]);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson($path, [...$flags, 'invitation_enabled' => true, 'version' => 2])->assertOk()->assertJsonPath('invitation_enabled', true)->assertJsonPath('version', 3);
    $this->assertDatabaseHas('settings_revisions', ['domain' => 'authentication', 'invitation_epoch' => 3, 'recovery_epoch' => 1]);
    $evidence = DB::table('activity_log')->where('log_name', 'settings_access')->where('revision', 2)->sole();
    expect(json_decode($evidence->attribute_changes, true)['settings.invitation_enabled'])->toBe(['before' => 'Enabled', 'after' => 'Disabled']);
});
