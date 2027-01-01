<?php

use App\Models\User;
use App\Notifications\AccountEmailChanged;
use App\Notifications\VerifyPendingEmailChange;
use App\Services\Auth\PortalSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

function pendingEmailFixture(): User
{
    setForceMfaFixture(false);
    config(['app.url' => 'https://portal.example.test']);
    $user = User::factory()->create(['password' => Hash::make('email-change-test-password')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));

    return $user;
}

function pendingEmailLink(): string
{
    $notification = Notification::sent(new AnonymousNotifiable, VerifyPendingEmailChange::class)->last();
    $url = $notification->toMail(new AnonymousNotifiable)->actionUrl;
    expect($url)->toStartWith('https://portal.example.test/api/v1/account/email/verify/');

    return parse_url($url, PHP_URL_PATH).'?'.parse_url($url, PHP_URL_QUERY);
}

it('retains the verified sign-in email until exact single use confirmation and revokes other devices only on promotion', function (): void {
    Notification::fake();
    $user = pendingEmailFixture();
    $old = $user->email;
    Password::broker()->createToken($user);
    DB::table('sessions')->insert(['id' => 'other-device-email-change', 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->getJson('/api/v1/account/profile')->assertJsonPath('profile_updated_at', null)->assertJsonPath('pending_email', null);
    $this->patchJson('/api/v1/account/profile', ['name' => 'Updated name', 'username' => $user->username, 'email' => 'new@example.test'])->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'email-change-test-password'])->assertCreated();
    $this->withServerVariables(['HTTP_HOST' => 'untrusted.example.test']);
    $profile = $this->patchJson('/api/v1/account/profile', ['name' => 'Updated name', 'username' => $user->username, 'email' => 'new@example.test'])
        ->assertOk()->assertJsonPath('email', $old)->assertJsonPath('email_verified', true)
        ->assertJsonPath('pending_email', 'new@example.test')->assertJsonStructure(['pending_email_expires_at', 'profile_updated_at'])
        ->assertJsonMissingPath('pending_email_nonce')->json();
    expect($profile['profile_updated_at'])->not->toBeNull();
    Notification::assertSentOnDemandOnce(VerifyPendingEmailChange::class);
    Notification::assertSentOnDemand(VerifyPendingEmailChange::class, fn ($notification, $channels, $notifiable) => $notifiable->routes['mail'] === 'new@example.test');
    Notification::assertSentOnDemandTimes(AccountEmailChanged::class, 0);
    $this->assertDatabaseHas('sessions', ['id' => 'other-device-email-change']);
    $this->assertDatabaseHas('password_reset_tokens', ['email' => $old]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated')->assertJsonPath('user.email', $old);
    $link = pendingEmailLink();
    $this->patchJson('/api/v1/account/profile', ['name' => 'Updated name', 'username' => $user->username, 'email' => 'new@example.test'])->assertOk()->assertJsonPath('pending_email', 'new@example.test');
    Notification::assertSentOnDemandOnce(VerifyPendingEmailChange::class);
    $this->getJson($link.'&tampered=1')->assertForbidden();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->get($link)->assertRedirect('/login')->assertHeader('Referrer-Policy', 'no-referrer')->assertSessionMissing('url.intended');
    $this->postJson('/api/v1/auth/login', ['identifier' => $old, 'password' => 'email-change-test-password'])->assertOk();
    $this->get($link)->assertRedirect('/account/profile?email-change=verified')->assertHeader('Referrer-Policy', 'no-referrer');
    $this->getJson('/api/v1/account/profile')->assertJsonPath('email', 'new@example.test')->assertJsonPath('email_verified', true)
        ->assertJsonPath('pending_email', null)->assertJsonPath('pending_email_expires_at', null);
    $this->getJson('/api/v1/access')->assertOk();
    $this->assertDatabaseMissing('sessions', ['id' => 'other-device-email-change']);
    $this->assertDatabaseMissing('password_reset_tokens', ['email' => $old]);
    Notification::assertSentOnDemandOnce(AccountEmailChanged::class);
    Notification::assertSentOnDemand(AccountEmailChanged::class, fn ($notification, $channels, $notifiable) => $notifiable->routes['mail'] === $old);
    $this->getJson($link)->assertForbidden();
    $this->get($link)->assertRedirect('/account/profile?email-change=invalid')->assertSessionMissing('url.intended');
});

it('requires correct owner, rotates resend links, handles expiry and conflict, and cancels only with fresh proof', function (): void {
    Notification::fake();
    $user = pendingEmailFixture();
    $other = pendingEmailFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'email-change-test-password'])->assertCreated();
    $this->patchJson('/api/v1/account/profile', ['name' => $user->name, 'username' => $user->username, 'email' => 'race@example.test'])->assertOk()->assertJsonPath('profile_updated_at', null);
    $first = pendingEmailLink();
    $this->postJson('/api/v1/account/email/resend')->assertNoContent();
    $second = pendingEmailLink();
    expect($second)->not->toBe($first);
    $this->getJson($first)->assertForbidden();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($other)])->actingAs($other, 'web');
    $this->getJson($second)->assertForbidden();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    User::factory()->create(['email' => 'race@example.test']);
    $this->getJson($second)->assertUnprocessable();
    expect($user->fresh()->email)->toBe($user->email);
    Notification::assertSentOnDemandTimes(AccountEmailChanged::class, 0);
    $this->travel(61)->minutes();
    $this->getJson($second)->assertForbidden();
    $this->deleteJson('/api/v1/account/email/pending')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'email-change-test-password'])->assertCreated();
    $this->deleteJson('/api/v1/account/email/pending')->assertNoContent();
    $this->getJson('/api/v1/account/profile')->assertJsonPath('pending_email', null);
    $this->postJson('/api/v1/account/email/resend')->assertStatus(409);
    $this->getJson($second)->assertForbidden();
});

it('invalidates unconfirmed email changes when credentials are rotated', function (): void {
    Notification::fake();
    $user = pendingEmailFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'email-change-test-password'])->assertCreated();
    $this->patchJson('/api/v1/account/profile', ['name' => $user->name, 'username' => $user->username, 'email' => 'pending@example.test'])->assertOk();
    $link = pendingEmailLink();
    $this->patchJson('/api/v1/account/password', ['current_password' => 'email-change-test-password', 'password' => 'changed-password-123', 'password_confirmation' => 'changed-password-123'])->assertNoContent();
    $this->getJson('/api/v1/account/profile')->assertJsonPath('pending_email', null);
    $this->getJson($link)->assertForbidden();
    Notification::assertSentOnDemandTimes(AccountEmailChanged::class, 0);
});
