<?php

use App\Models\User;
use App\Notifications\VerifyPendingEmailChange;
use App\Services\Auth\PortalSession;
use App\Support\PortalUrl;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

it('keeps the root default while rejecting unsafe or reserved SPA prefixes', function (): void {
    config(['portal.url_prefix' => '']);
    expect(PortalUrl::path('/login'))->toBe('/login');
    $this->getJson('/api/v1/auth/session')->assertOk()->assertHeader('X-Portal-Url-Prefix', '/');
    $this->get('/sanctum/csrf-cookie')->assertNoContent()->assertHeader('X-Portal-Url-Prefix', '/');
    $this->getJson('/api/v1/health')->assertOk()->assertHeaderMissing('X-Portal-Url-Prefix')->assertHeaderMissing('Set-Cookie');

    foreach (['/', 'portal', '/portal/', '//evil.example', '/api', '/api/nested', '/sanctum', '/up', '/a/../b', '/portal%2Ffoo', '/portal?x=1', '/portal#x', "/portal\n", '/Uppercase', 'https://evil.example'] as $prefix) {
        config(['portal.url_prefix' => $prefix]);
        expect(fn () => PortalUrl::prefix())->toThrow(LogicException::class);
    }
    config(['portal.url_prefix' => '/workspace/portal']);
    expect(PortalUrl::path('/login'))->toBe('/workspace/portal/login');
    expect(fn () => PortalUrl::path('//evil.example'))->toThrow(LogicException::class);
});

it('preserves root API and signed email paths while prefixing the SPA destinations and reset link', function (): void {
    config(['portal.url_prefix' => '/portal', 'app.url' => 'https://example.test', 'app.env' => 'production']);
    setForceMfaFixture(false);
    $user = User::factory()->unverified()->create(['password' => Hash::make('prefix-test-password')]);
    $this->getJson('/api/v1/health')->assertOk()->assertHeaderMissing('Set-Cookie');
    $this->getJson('/portal/api/v1/health')->assertNotFound();
    $this->get('/sanctum/csrf-cookie')->assertNoContent()->assertHeader('X-Portal-Url-Prefix', '/portal');
    $this->getJson('/api/v1/auth/session')->assertOk()->assertHeader('X-Portal-Url-Prefix', '/portal')->assertJsonPath('state', 'guest');

    $reset = (new ResetPassword('synthetic-token'))->toMail($user)->actionUrl;
    expect($reset)->toStartWith('https://example.test/portal/reset-password?');
    expect($reset)->not->toContain('/portal/portal/');
    $signedUrl = (new VerifyEmail)->toMail($user)->actionUrl;
    expect($signedUrl)->toStartWith('https://example.test/api/v1/auth/email/verify/');
    $signed = parse_url($signedUrl, PHP_URL_PATH).'?'.parse_url($signedUrl, PHP_URL_QUERY);
    $this->get($signed)->assertRedirect('/portal/login')->assertHeader('Referrer-Policy', 'no-referrer');

    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->get($signed.'&tampered=1')->assertRedirect('/portal/verify-email?error=invalid-link');
    $this->get($signed)->assertRedirect('/portal/verify-email?verified=1');
    expect($user->fresh()->hasVerifiedEmail())->toBeTrue();

    $user = $user->fresh();
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    Notification::fake();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'prefix-test-password'])->assertCreated();
    $this->patchJson('/api/v1/account/profile', ['name' => $user->name, 'username' => $user->username, 'email' => 'prefix-new@example.test'])->assertOk();
    $notification = Notification::sent(new AnonymousNotifiable, VerifyPendingEmailChange::class)->last();
    $pendingUrl = $notification->toMail(new AnonymousNotifiable)->actionUrl;
    expect($pendingUrl)->toStartWith('https://example.test/api/v1/account/email/verify/');
    $pending = parse_url($pendingUrl, PHP_URL_PATH).'?'.parse_url($pendingUrl, PHP_URL_QUERY);
    $this->get($pending.'&tampered=1')->assertRedirect('/portal/account/profile?email-change=invalid');
    $this->get($pending)->assertRedirect('/portal/account/profile?email-change=verified');
});
