<?php

use App\Enums\Installation\TeamsMode;
use App\Http\Middleware\PortalAuthBoundary;
use App\Http\Middleware\RequireAccountAccess;
use App\Models\User;
use App\Notifications\QueuedVerifyEmail;
use App\Services\Auth\PortalSession;
use App\Support\Installation\ProductProfile;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Symfony\Component\Yaml\Yaml;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(true);
});

it('returns a guest session and denies privileged access', function (): void {
    $this->getJson('/api/v1/auth/session')->assertOk()->assertExactJson([
        'state' => 'guest', 'user' => null, 'capabilities' => [], 'mfa_required' => true,
    ])->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson('/api/v1/access')->assertUnauthorized();
});

it('requires verification then enrollment before explicit app access', function (): void {
    $user = User::factory()->unverified()->create(['password' => Hash::make('test-secret-123')]);
    Permission::findOrCreate('admin.console.enter', 'web');
    $role = Role::create(['name' => 'test-admin', 'guard_name' => 'web']);
    $role->givePermissionTo('admin.console.enter');
    $user->assignRole($role);

    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'test-secret-123'])
        ->assertOk()->assertExactJson(['two_factor' => false]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'verification_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
    $user->markEmailAsVerified();
    auth()->forgetGuards();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required');
    $this->getJson('/api/v1/access')->assertForbidden();
});

it('does not infer a grant from a verified account when optional MFA is off', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web')->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
});

it('enrolls with fresh proof, protects secrets and requires recovery acknowledgement', function (): void {
    $user = User::factory()->create(['password' => Hash::make('test-secret-123')]);
    $role = Role::create(['name' => 'test-admin', 'guard_name' => 'web']);
    $role->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $user->assignRole($role);

    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'wrong'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'test-secret-123'])->assertCreated();
    $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertStatus(409);
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->json('secretKey');
    $this->postJson('/api/v1/auth/user/two-factor-authentication', ['force' => true])->assertOk();
    $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertJsonPath('secretKey', $secret);
    $qrUrl = $this->getJson('/api/v1/auth/user/two-factor-qr-code')->assertOk()->assertJsonStructure(['svg', 'url'])->assertHeader('Cache-Control', 'no-store, private')->json('url');
    expect(rawurldecode(parse_url($qrUrl, PHP_URL_PATH)))->toEndWith(':'.$user->email);
    expect($user->fresh()->two_factor_recovery_code_total)->toBe(8);
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertForbidden();
    $this->getJson('/api/v1/access')->assertForbidden();
    $otp = app(Google2FA::class)->getCurrentOtp($secret);
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => $otp])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_recovery_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
    $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertForbidden();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertStatus(409);
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->assertJsonCount(8)->assertHeader('Cache-Control', 'no-store, private');
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated')->assertJsonPath('capabilities', ['admin.console.enter']);
    $this->getJson('/api/v1/access')->assertExactJson(['capabilities' => ['admin.console.enter']]);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'test-secret-123'])->assertCreated();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertForbidden();
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(409);
    $role->revokePermissionTo('admin.console.enter');
    $user->refresh();
    $this->getJson('/api/v1/access')->assertForbidden();
});

it('requires and cancels a pending challenge and consumes recovery codes', function (): void {
    $secret = app(Google2FA::class)->generateSecretKey();
    $user = User::factory()->create(['password' => Hash::make('test-secret-123')]);
    $user->forceFill([
        'two_factor_secret' => encrypt($secret),
        'two_factor_confirmed_at' => now(),
        'two_factor_recovery_codes' => encrypt(json_encode(['recovery-code'], JSON_THROW_ON_ERROR)),
    ])->save();
    $login = ['identifier' => $user->email, 'password' => 'test-secret-123'];

    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'two_factor_challenge')->assertJsonPath('user', null);
    $this->getJson('/api/v1/access')->assertUnauthorized();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => '123456', 'recovery_code' => 'recovery-code'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/cancel-challenge')->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'recovery-code'])->assertUnauthorized();

    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'recovery-code'])->assertOk()->assertExactJson(['remaining' => 0, 'total' => 1]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    expect($user->fresh()->recoveryCodes())->toBe([]);
    expect($user->fresh()->recoveryCodeCounts())->toBe(['remaining' => 0, 'total' => 1]);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');

    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'recovery-code'])->assertUnprocessable();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'two_factor_challenge');
});

it('preserves a signed verification boundary and no-store csrf cookie', function (): void {
    Notification::fake();
    $user = User::factory()->unverified()->create();
    $other = User::factory()->unverified()->create();
    $this->get('/sanctum/csrf-cookie')->assertNoContent()->assertCookie('XSRF-TOKEN')->assertHeader('Cache-Control', 'no-store, private');
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web')->postJson('/api/v1/auth/email/verification-notification')->assertAccepted();
    Notification::assertSentTo($user, QueuedVerifyEmail::class);
    $signedOther = URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $other->id, 'hash' => sha1($other->email)], absolute: false);
    $this->getJson($signedOther)->assertForbidden();
    $signedUser = URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $user->id, 'hash' => sha1($user->email)], absolute: false);
    $this->getJson($signedUser.'&tampered=1')->assertForbidden();
    $this->getJson($signedUser)->assertNoContent();
    expect($user->fresh()->hasVerifiedEmail())->toBeTrue();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required');
});

it('never treats a factor enrolled in a different session as proof for the current browser', function (): void {
    $user = User::factory()->create();
    $role = Role::create(['name' => 'test-admin', 'guard_name' => 'web']);
    $role->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $user->assignRole($role);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web')->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required');

    $user->forceFill(['two_factor_secret' => encrypt('different-session-enrolled'), 'two_factor_confirmed_at' => now()])->save();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest')->assertJsonPath('user', null);
    $this->getJson('/api/v1/access')->assertUnauthorized();
});

it('expires pending MFA challenge after five minutes and throttles invalid credentials', function (): void {
    $secret = app(Google2FA::class)->generateSecretKey();
    $user = User::factory()->create(['password' => Hash::make('test-secret-123')]);
    $user->forceFill([
        'two_factor_secret' => encrypt($secret),
        'two_factor_confirmed_at' => now(),
    ])->save();

    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'test-secret-123'])
        ->assertExactJson(['two_factor' => true]);
    $this->travel(6)->minutes();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => '123456'])->assertUnauthorized();
    $this->travelBack();

    for ($attempt = 0; $attempt < 5; $attempt++) {
        $this->postJson('/api/v1/auth/login', ['identifier' => 'unknown@example.test', 'password' => 'incorrect'])
            ->assertUnprocessable();
    }
    $this->postJson('/api/v1/auth/login', ['identifier' => 'unknown@example.test', 'password' => 'incorrect'])
        ->assertTooManyRequests();
});

it('accepts one valid TOTP challenge with an explicit capability and no recovery acknowledgement on returning sign-in', function (): void {
    $secret = app(Google2FA::class)->generateSecretKey();
    $user = User::factory()->create(['password' => Hash::make('test-secret-123')]);
    $user->forceFill([
        'two_factor_secret' => encrypt($secret),
        'two_factor_confirmed_at' => now(),
    ])->save();
    $role = Role::create(['name' => 'test-admin', 'guard_name' => 'web']);
    $role->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $user->assignRole($role);

    $login = ['identifier' => $user->email, 'password' => 'test-secret-123'];
    $code = app(Google2FA::class)->getCurrentOtp($secret);
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated')->assertJsonPath('capabilities', ['admin.console.enter']);
    $this->getJson('/api/v1/access')->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => $code])->assertUnprocessable();
    $this->getJson('/api/v1/access')->assertUnauthorized();
});

it('redirects browser verification failures safely but keeps JSON errors', function (): void {
    $user = User::factory()->unverified()->create();
    $signed = URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $user->id, 'hash' => sha1($user->email)], absolute: false);
    $this->get($signed)->assertRedirect('/login')->assertHeader('Location', '/login')->assertHeader('Referrer-Policy', 'no-referrer')->assertSessionMissing('url.intended');
    $this->getJson($signed)->assertUnauthorized();

    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web')->get($signed.'&tampered=1')->assertRedirect('/verify-email?error=invalid-link')->assertSessionMissing('url.intended');
    $this->getJson($signed.'&tampered=1')->assertForbidden();
    expect($user->fresh()->hasVerifiedEmail())->toBeFalse();
    $this->get($signed)->assertRedirect('/verify-email?verified=1')->assertHeader('Location', '/verify-email?verified=1')->assertHeader('Referrer-Policy', 'no-referrer');
});

it('keeps versioned API paths unique and separates stateless from cookie routes', function (): void {
    $routes = collect(app('router')->getRoutes()->getRoutes());
    $api = $routes->filter(fn ($route) => str_starts_with($route->uri(), 'api/'));
    $contract = Yaml::parseFile(base_path('contracts/openapi/v1.yaml'));
    $methods = ['get', 'head', 'post', 'put', 'patch', 'delete', 'options', 'trace'];
    $expected = [];
    $nonApi = [];
    $singleWorkspace = ProductProfile::teamsMode() === TeamsMode::SingleWorkspace;
    foreach ($contract['paths'] as $path => $operations) {
        // The contract describes both immutable installation modes; only the
        // selected Chat family is registered. All other API operations must match.
        if (($singleWorkspace && str_starts_with($path, '/api/v1/workspace/{team}/chat/'))
            || (! $singleWorkspace && str_starts_with($path, '/api/v1/chat/direct-'))) {
            continue;
        }
        foreach ($operations as $method => $operation) {
            if (! in_array($method, $methods, true)) {
                continue;
            }
            $key = strtoupper($method).' '.$path;
            if (str_starts_with($path, '/api/v1/')) {
                $expected[] = $key;
            } else {
                $nonApi[] = $key;
            }
        }
    }
    $actual = [];
    foreach ($api as $route) {
        foreach ($route->methods() as $method) {
            // Laravel automatically registers HEAD alongside GET.
            if ($method === 'HEAD' && in_array('GET', $route->methods(), true)) {
                continue;
            }
            $actual[] = $method.' /'.$route->uri();
        }
    }
    sort($expected);
    sort($actual);
    expect($nonApi)->toBe(['GET /sanctum/csrf-cookie']);
    expect($actual)->toBe($expected);
    expect($actual)->toBe(array_values(array_unique($actual)));
    expect($api->where('uri', 'api/v1/teams/{team}/roles/{role}')->count())->toBe(2);
    expect($api->pluck('uri')->unique()->count())->toBe(count(array_unique(array_map(fn (string $operation): string => explode(' ', $operation, 2)[1], $expected))));
    expect($api->where('uri', 'api/v1/modules/addons')->count())->toBe(1);
    expect($api->where('uri', 'api/v1/modules/addons/{addon}/activation/review')->count())->toBe(1);
    expect($api->where('uri', 'api/v1/settings/modules/news')->count())->toBe(1);
    expect($api->where('uri', 'api/v1/settings/modules/chat')->count())->toBe(1);
    expect($api->filter(fn ($route) => str_starts_with($route->uri(), 'api/v1/settings/catalog')))->toBeEmpty();
    expect($api->where('uri', 'api/v1/users/invitations/export')->count())->toBe(1);
    expect($api->where('uri', 'api/v1/realtime/presence')->count())->toBe(1);
    expect($api->where('uri', 'api/v1/account/profile/avatar')->count())->toBe(1);
    expect($api->where('uri', 'api/v1/account/notification-preferences')->count())->toBe(2);
    expect($api->where('uri', 'api/v1/account/notifications/{id}/download')->count())->toBe(1);
    $pushTest = $api->where('uri', 'api/v1/account/web-push/test');
    expect($pushTest->count())->toBe(1);
    expect($pushTest->first()->methods())->toBe(['POST']);
    expect($pushTest->first()->middleware())->toContain(
        PortalAuthBoundary::class,
        'auth:sanctum',
        RequireAccountAccess::class,
        'throttle:3,1,account-web-push-test',
    );
    $pushResult = $api->where('uri', 'api/v1/account/web-push/test/{id}')->sole();
    expect($pushResult->methods())->toContain('GET');
    expect($pushResult->middleware())->toContain(
        PortalAuthBoundary::class,
        'auth:sanctum',
        RequireAccountAccess::class,
        'throttle:30,1,account-web-push-test-result',
    );
    expect($api->every(fn ($route) => str_starts_with($route->uri(), 'api/v1/')))->toBeTrue();
    $health = $api->first(fn ($route) => $route->uri() === 'api/v1/health');
    expect($health->middleware())->toContain('api')->not->toContain('web', 'api.session');
    expect($api->reject(fn ($route) => $route->uri() === 'api/v1/health')
        ->every(fn ($route) => in_array('api', $route->middleware(), true) && in_array('api.session', $route->middleware(), true) && ! in_array('web', $route->middleware(), true)))->toBeTrue();
    expect($routes->where('uri', 'sanctum/csrf-cookie')->count())->toBe(1);
    expect($routes->reject(fn ($route) => str_starts_with($route->uri(), 'api/v1/'))->pluck('uri')->sort()->values()->all())->toBe(['sanctum/csrf-cookie', 'up']);
    expect(Route::has('verification.verify'))->toBeTrue();
    $this->postJson('/login', ['email' => 'not@real.test', 'password' => 'unused'])->assertNotFound();
    setRuntimeAuthFixture(['registration_enabled' => false]);
    $this->postJson('/api/v1/auth/register', ['email' => 'not@real.test'])->assertForbidden();
    $this->postJson('/api/v1/auth/passkeys/login')->assertForbidden();
});

it('generates signed verification mail to the configured SPA origin independent of proxy hosts', function (): void {
    config(['app.url' => 'https://portal.example.test', 'app.env' => 'production']);
    $user = User::factory()->unverified()->create();
    $this->withServerVariables(['HTTP_HOST' => 'untrusted.example.test'])
        ->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web')->getJson('/api/v1/auth/session')->assertOk();
    $mail = (new VerifyEmail)->toMail($user);
    $action = $mail->actionUrl;
    expect($action)->toStartWith('https://portal.example.test/api/v1/auth/email/verify/');
    expect($action)->not->toContain('untrusted.example.test');
    $path = parse_url($action, PHP_URL_PATH).'?'.parse_url($action, PHP_URL_QUERY);

    $this->withServerVariables(['HTTP_HOST' => '127.0.0.1:8000']);
    $this->getJson($path.'&injected=1')->assertForbidden();
    $this->get($path)->assertRedirect('/verify-email?verified=1')->assertHeader('Location', '/verify-email?verified=1');
    expect($user->fresh()->hasVerifiedEmail())->toBeTrue();
});

it('requires an actual trusted origin for verification mail', function (string $origin): void {
    config(['app.url' => $origin, 'app.env' => 'production']);
    $user = User::factory()->unverified()->create();
    expect(fn () => (new VerifyEmail)->toMail($user))->toThrow(LogicException::class);
})->with([
    'http://localhost:5173',
    'https://user:secret@example.test',
    'https://portal.example.test/path',
    'https://portal.example.test?query=value',
    'https://portal.example.test#fragment',
    'javascript:invalid',
]);

it('allows a loopback SPA origin in local development', function (): void {
    config(['app.url' => 'http://localhost:5173', 'app.env' => 'local']);
    $user = User::factory()->unverified()->create();
    expect((new VerifyEmail)->toMail($user)->actionUrl)->toStartWith('http://localhost:5173/api/v1/auth/email/verify/');
});

it('requires genuine CSRF tokens on session API mutations and accepts a direct signed email link without origin headers', function (): void {
    $user = User::factory()->unverified()->create(['password' => Hash::make('original-password-test')]);
    $token = Str::random(40);

    // Laravel normally bypasses CSRF while running tests. Only this test
    // switches the application environment binding to exercise real middleware.
    app()->instance('env', 'local');
    try {
        $this->getJson('/api/v1/health')->assertOk()->assertHeaderMissing('Set-Cookie');
        $this->get('/sanctum/csrf-cookie')->assertNoContent()->assertCookie('XSRF-TOKEN');
        $this->withSession(['_token' => $token]);
        $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertStatus(419);
        $this->patchJson('/api/v1/account/profile', ['name' => 'Invalid CSRF'])->assertStatus(419);
        $this->postJson('/api/v1/account/web-push/test', ['account_id' => (string) $user->id])->assertStatus(419);
        $this->withHeader('X-CSRF-TOKEN', $token)->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-password-test'])->assertOk();
        $this->flushHeaders();
        $signed = URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $user->id, 'hash' => sha1($user->email)], absolute: false);
        $this->get($signed)->assertRedirect('/verify-email?verified=1')->assertHeader('Referrer-Policy', 'no-referrer');
        expect($user->fresh()->hasVerifiedEmail())->toBeTrue();
    } finally {
        app()->instance('env', 'testing');
    }
});

it('accepts case insensitive username or email and shares throttling across aliases', function (): void {
    $user = User::factory()->create(['username' => 'sample.handle', 'email' => 'sample@example.test', 'password' => Hash::make('username-test-password')]);
    $this->postJson('/api/v1/auth/login', ['identifier' => 'SAMPLE.HANDLE', 'password' => 'username-test-password'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('user.username', $user->username)->assertJsonPath('user.email', $user->email);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', ['identifier' => 'SAMPLE@EXAMPLE.TEST', 'password' => 'username-test-password'])->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'wrong'])->assertUnprocessable()->assertJsonValidationErrors('identifier');
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->username, 'password' => 'wrong'])->assertUnprocessable()->assertJsonValidationErrors('identifier');
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->username, 'password' => 'wrong'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'wrong'])->assertTooManyRequests();
});

it('never reuses a consumed code from an independently pending sign-in and reaches zero without losing TOTP', function (): void {
    $secret = app(Google2FA::class)->generateSecretKey();
    $user = User::factory()->create(['password' => Hash::make('test-secret-123')]);
    $user->forceFill([
        'two_factor_secret' => encrypt($secret),
        'two_factor_confirmed_at' => now(),
        'two_factor_recovery_codes' => encrypt(json_encode(['synthetic-code-a', 'synthetic-code-b'], JSON_THROW_ON_ERROR)),
        'two_factor_recovery_code_total' => 2,
    ])->save();
    $login = ['identifier' => $user->email, 'password' => 'test-secret-123'];

    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $earlierPendingSession = session()->all();
    $this->postJson('/api/v1/auth/cancel-challenge')->assertNoContent();
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'synthetic-code-a'])
        ->assertOk()->assertExactJson(['remaining' => 1, 'total' => 2]);
    expect($user->fresh()->recoveryCodes())->toBe(['synthetic-code-b']);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();

    // Restore another pending challenge captured before consumption. It must
    // consult the locked current account row rather than its earlier code list.
    $this->withSession($earlierPendingSession)->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'synthetic-code-a'])
        ->assertUnprocessable()->assertJsonMissingPath('remaining')->assertJsonMissingPath('total');
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'two_factor_challenge')->assertJsonPath('user', null);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'synthetic-code-b'])
        ->assertOk()->assertExactJson(['remaining' => 0, 'total' => 2]);
    expect($user->fresh()->recoveryCodes())->toBe([]);
    expect($user->fresh()->recoveryCodeCounts())->toBe(['remaining' => 0, 'total' => 2]);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', $login)->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])
        ->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
});

it('keeps verified enrollment inactive until activation and cancels only its owned draft', function (): void {
    setForceMfaFixture(true);
    $user = User::factory()->create(['password' => Hash::make('test-secret-123')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'test-secret-123'])->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'test-secret-123'])->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $ownerToken = session()->get('portal.enrollment_token');
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertOk();
    expect($user->fresh()->two_factor_confirmed_at)->toBeNull()
        ->and($user->fresh()->two_factor_enrollment_verified_at)->not->toBeNull();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_recovery_required');
    $this->getJson('/api/v1/access')->assertForbidden();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->assertJsonCount(8);

    // A concurrent browser with the same account cannot borrow the session's draft.
    session()->forget(['portal.enrollment_token', 'portal.enrollment_user', 'portal.recovery_pending', 'portal.recovery_issued', 'portal.account_enrollment']);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required');
    $this->getJson('/api/v1/access')->assertForbidden();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertForbidden();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertForbidden();
    $this->deleteJson('/api/v1/auth/user/two-factor-enrollment')->assertStatus(409);
    expect($user->fresh()->two_factor_enrollment_verified_at)->not->toBeNull();

    $this->withSession(['portal.enrollment_token' => $ownerToken]);
    $beforeId = session()->getId();
    $beforeToken = session()->token();
    $this->deleteJson('/api/v1/auth/user/two-factor-enrollment')->assertNoContent();
    expect(session()->getId())->not->toBe($beforeId);
    expect(session()->token())->not->toBe($beforeToken);
    expect($user->fresh()->two_factor_secret)->toBeNull()
        ->and($user->fresh()->two_factor_recovery_codes)->toBeNull()
        ->and($user->fresh()->two_factor_confirmed_at)->toBeNull()
        ->and($user->fresh()->two_factor_enrollment_owner)->toBeNull()
        ->and($user->fresh()->two_factor_enrollment_verified_at)->toBeNull();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required');
    $this->getJson('/api/v1/access')->assertForbidden();

    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'test-secret-123'])->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $newToken = session()->get('portal.enrollment_token');
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertOk();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertStatus(409);
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertNoContent();
    expect($user->fresh()->two_factor_confirmed_at)->not->toBeNull()
        ->and($user->fresh()->two_factor_enrollment_owner)->toBeNull();
    $this->getJson('/api/v1/access')->assertOk();
    $this->withSession(['portal.enrollment_token' => $newToken]);
    $this->deleteJson('/api/v1/auth/user/two-factor-enrollment')->assertStatus(409);
    expect($user->fresh()->two_factor_confirmed_at)->not->toBeNull();
});

it('supersedes only an unactivated stale draft after fresh proof and preserves optional account access on cancellation', function (): void {
    setForceMfaFixture(false);
    setRuntimeFixture('authentication', ['passkeys_enabled' => false]);
    config(['portal.passkeys_capable' => false]);
    $user = User::factory()->create(['password' => Hash::make('test-secret-123')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'test-secret-123'])->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'test-secret-123'])->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $oldToken = session()->get('portal.enrollment_token');
    $oldSecret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');

    session()->forget(['portal.enrollment_token', 'portal.enrollment_user', 'portal.account_enrollment']);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'test-secret-123'])->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $newToken = session()->get('portal.enrollment_token');
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');
    expect($newToken)->not->toBe($oldToken);
    expect($secret)->not->toBe($oldSecret);
    $this->withSession(['portal.enrollment_token' => $oldToken]);
    $this->deleteJson('/api/v1/auth/user/two-factor-enrollment')->assertStatus(409);
    $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertForbidden();
    $this->withSession(['portal.enrollment_token' => $newToken]);
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertOk();
    $this->getJson('/api/v1/account/security')->assertJsonPath('totp_enabled', false)->assertJsonPath('totp_recovery_pending', true);
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk();
    $this->deleteJson('/api/v1/auth/user/two-factor-enrollment')->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/account/security')->assertJsonPath('totp_enabled', false)->assertJsonPath('totp_recovery_pending', false);
    $this->getJson('/api/v1/access')->assertOk();
});
