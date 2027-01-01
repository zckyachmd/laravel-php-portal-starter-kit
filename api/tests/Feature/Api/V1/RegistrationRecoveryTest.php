<?php

use App\Jobs\SendPortalPasswordResetLink;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

it('defaults registration on and creates a restricted user only when enabled', function (): void {
    Notification::fake();
    $data = ['name' => 'Synthetic User', 'username' => 'synthetic-user', 'email' => 'NEW@EXAMPLE.TEST', 'password' => 'a-long-test-password', 'password_confirmation' => 'a-long-test-password'];
    $this->getJson('/api/v1/auth/options')->assertExactJson(['registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true, 'invitation_enabled' => true, 'invitation_available' => true, 'passkeys_enabled' => false, 'allow_username_sign_in' => true, 'password_policy' => ['password_min_length' => 8, 'password_max_bytes' => 72, 'password_require_uppercase' => false, 'password_require_lowercase' => false, 'password_require_digit' => false, 'password_require_symbol' => false]]);
    setRuntimeAuthFixture(['registration_enabled' => false]);
    $this->getJson('/api/v1/auth/options')->assertJsonPath('registration_enabled', false);
    $this->postJson('/api/v1/auth/register', $data)->assertForbidden();
    expect(User::count())->toBe(0);
    setRuntimeAuthFixture(['registration_enabled' => true]);
    $this->getJson('/api/v1/auth/options')->assertExactJson(['registration_enabled' => true, 'forgot_password_enabled' => true, 'reset_email_enabled' => true, 'invitation_enabled' => true, 'invitation_available' => true, 'passkeys_enabled' => false, 'allow_username_sign_in' => true, 'password_policy' => ['password_min_length' => 8, 'password_max_bytes' => 72, 'password_require_uppercase' => false, 'password_require_lowercase' => false, 'password_require_digit' => false, 'password_require_symbol' => false]]);
    $this->postJson('/api/v1/auth/register', $data + ['is_admin' => true, 'role' => 'Super Admin'])->assertCreated();
    $user = User::where('email', 'new@example.test')->sole();
    expect($user->hasVerifiedEmail())->toBeFalse();
    expect($user->getAllPermissions()->isEmpty())->toBeTrue();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'verification_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
    $this->postJson('/api/v1/auth/register', $data)->assertStatus(409);
});

it('accepts reset mail requests uniformly without identifying existing users', function (): void {
    Queue::fake();
    User::factory()->create(['email' => 'known@example.test']);
    $known = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'known@example.test'])->assertAccepted();
    $unknown = $this->postJson('/api/v1/auth/forgot-password', ['email' => 'unknown@example.test'])->assertAccepted();
    expect($known->getContent())->toBe($unknown->getContent());
    $this->postJson('/api/v1/auth/forgot-password', ['email' => 'not-email'])->assertUnprocessable();
});

it('resets a password exactly once without authenticating or removing MFA', function (): void {
    $user = User::factory()->create(['password' => Hash::make('original-test-password')]);
    $user->forceFill(['two_factor_secret' => encrypt('synthetic-secret'), 'two_factor_confirmed_at' => now()])->save();
    $originalFactor = $user->two_factor_secret;
    $token = Password::broker()->createToken($user);
    $data = ['email' => $user->email, 'token' => $token, 'password' => 'replacement-test-password', 'password_confirmation' => 'replacement-test-password'];
    $this->postJson('/api/v1/auth/reset-password', $data)->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    expect(Hash::check('replacement-test-password', $user->fresh()->password))->toBeTrue();
    expect($user->fresh()->two_factor_secret)->toBe($originalFactor);
    $this->postJson('/api/v1/auth/reset-password', $data)->assertUnprocessable();
});

it('queues identical reset jobs and builds a trusted SPA link only for an existing account', function (): void {
    config(['app.url' => 'http://localhost:5173', 'app.env' => 'local']);
    Queue::fake();
    $user = User::factory()->create(['email' => 'known@example.test']);
    $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])->assertAccepted();
    $this->postJson('/api/v1/auth/forgot-password', ['email' => 'unknown@example.test'])->assertAccepted();
    Queue::assertPushed(SendPortalPasswordResetLink::class, 2);

    Notification::fake();
    (new SendPortalPasswordResetLink($user->email, 1))->handle();
    (new SendPortalPasswordResetLink('unknown@example.test', 1))->handle();
    Notification::assertSentTo($user, ResetPassword::class, function ($notification) use ($user): bool {
        $url = $notification->toMail($user)->actionUrl;

        return str_starts_with($url, 'http://localhost:5173/reset-password?token=') && str_contains($url, 'email=known%40example.test');
    });
    Notification::assertCount(1);
});

it('revokes only target user database sessions on reset and rejects old pending credential proof', function (): void {
    $user = User::factory()->create(['password' => Hash::make('original-test-password')]);
    $other = User::factory()->create();
    $secret = app(Google2FA::class)->generateSecretKey();
    $user->forceFill(['two_factor_secret' => encrypt($secret), 'two_factor_confirmed_at' => now()])->save();
    foreach (['target-session' => $user->id, 'other-session' => $other->id] as $id => $userId) {
        DB::table('sessions')->insert(['id' => $id, 'user_id' => $userId, 'payload' => '', 'last_activity' => now()->timestamp]);
    }
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'original-test-password'])->assertExactJson(['two_factor' => true]);
    $pending = session()->all();
    $this->postJson('/api/v1/auth/cancel-challenge')->assertNoContent();
    $token = Password::broker()->createToken($user);
    $this->postJson('/api/v1/auth/reset-password', ['email' => $user->email, 'token' => $token, 'password' => 'new-password-123', 'password_confirmation' => 'new-password-123'])->assertNoContent();
    $this->assertDatabaseMissing('sessions', ['id' => 'target-session']);
    $this->assertDatabaseHas('sessions', ['id' => 'other-session']);
    $this->withSession($pending)->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    $this->postJson('/api/v1/auth/two-factor-challenge', ['code' => '123456'])->assertUnauthorized();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'new-password-123'])->assertExactJson(['two_factor' => true]);
});

it('returns the same invalid token response for unknown email and expired token', function (): void {
    $user = User::factory()->create();
    $token = Password::broker()->createToken($user);
    $this->travel(61)->minutes();
    $password = ['password' => 'replacement-test-password', 'password_confirmation' => 'replacement-test-password'];
    $expired = $this->postJson('/api/v1/auth/reset-password', $password + ['email' => $user->email, 'token' => $token])->assertUnprocessable();
    $unknown = $this->postJson('/api/v1/auth/reset-password', $password + ['email' => 'missing@example.test', 'token' => $token])->assertUnprocessable();
    expect($expired->json())->toBe($unknown->json());
});

it('accepts exactly eight characters under the fresh default and rejects seven', function (): void {
    Notification::fake();
    setRuntimeAuthFixture(['registration_enabled' => true]);
    $data = ['name' => 'Eight Character Fixture', 'email' => 'eight-character@example.test'];
    $this->postJson('/api/v1/auth/register', $data + ['password' => 'Abcd!12', 'password_confirmation' => 'Abcd!12'])
        ->assertUnprocessable()->assertJsonValidationErrors('password');
    $this->postJson('/api/v1/auth/register', $data + ['password' => 'Abcd!123', 'password_confirmation' => 'Abcd!123'])->assertCreated();
    expect(User::where('email', $data['email'])->sole()->password_change_required)->toBeFalse();
});

it('validates passwords using character minimum and the bcrypt byte boundary', function (): void {
    Notification::fake();
    setRuntimeAuthFixture(['registration_enabled' => true]);
    $valid = str_repeat('é', 36);
    $invalid = str_repeat('é', 37);
    $data = ['name' => 'Synthetic User', 'username' => 'synthetic-user', 'email' => 'bytes@example.test'];

    foreach (['short', $invalid, str_repeat('a', 12)."\0b"] as $password) {
        $this->postJson('/api/v1/auth/register', $data + ['password' => $password, 'password_confirmation' => $password])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
    }
    expect(User::where('email', $data['email'])->exists())->toBeFalse();
    $this->postJson('/api/v1/auth/register', $data + ['password' => $valid, 'password_confirmation' => $valid])->assertCreated();
    expect(Hash::check($valid, User::where('email', $data['email'])->sole()->getAuthPassword()))->toBeTrue();
});

it('normalizes registration username and rejects duplicate or malformed handles', function (): void {
    setRuntimeAuthFixture(['registration_enabled' => true]);
    User::factory()->create(['username' => 'existing-handle']);
    $data = ['name' => 'Synthetic User', 'email' => 'registered@example.test', 'password' => 'new-password-test', 'password_confirmation' => 'new-password-test'];
    $this->postJson('/api/v1/auth/register', $data + ['username' => 'EXISTING-HANDLE'])->assertUnprocessable()->assertJsonValidationErrors('username');
    $this->postJson('/api/v1/auth/register', $data + ['username' => 'some@email'])->assertUnprocessable()->assertJsonValidationErrors('username');
    Notification::fake();
    $this->postJson('/api/v1/auth/register', $data + ['username' => 'New.User'])->assertCreated();
    $this->assertDatabaseHas('users', ['username' => 'new.user', 'email' => 'registered@example.test']);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('user.username', 'new.user')->assertJsonPath('state', 'verification_required');
});

it('returns a field error for a unique username collision after validation', function (): void {
    setRuntimeAuthFixture(['registration_enabled' => true]);
    User::creating(function (User $user): void {
        if ($user->username === 'race-handle') {
            DB::table('users')->insert(['id' => (string) Str::uuid7(), 'passkey_user_handle' => bin2hex(random_bytes(32)), 'name' => 'Race fixture', 'username' => 'race-handle', 'email' => 'racer@example.test', 'password' => $user->password]);
        }
    });
    $this->postJson('/api/v1/auth/register', ['name' => 'Synthetic User', 'username' => 'race-handle', 'email' => 'synthetic@example.test', 'password' => 'new-password-test', 'password_confirmation' => 'new-password-test'])
        ->assertUnprocessable()->assertJsonValidationErrors('username');
    $this->assertDatabaseMissing('users', ['email' => 'synthetic@example.test']);
});

it('registers without a username using a neutral unique handle and retains verification', function (): void {
    Notification::fake();
    $data = ['name' => 'Synthetic Signup', 'email' => 'private-name@example.test', 'password' => 'new-password-test', 'password_confirmation' => 'new-password-test'];
    $this->postJson('/api/v1/auth/register', $data)->assertCreated();
    $user = User::where('email', $data['email'])->sole();
    expect($user->username)->toMatch('/^user-[a-z0-9]{24}$/')->not->toContain('private-name');
    expect($user->hasVerifiedEmail())->toBeFalse();
    expect($user->getAllPermissions()->isEmpty())->toBeTrue();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'verification_required')->assertJsonPath('user.username', $user->username);
});

it('retries an automatically generated username after a database uniqueness collision', function (): void {
    Notification::fake();
    User::factory()->create(['username' => 'user-'.str_repeat('a', 24), 'email' => 'prior@example.test']);
    $attempt = 0;
    Str::createRandomStringsUsing(function (int $length) use (&$attempt): string {
        if ($length === 24) {
            return str_repeat(++$attempt === 1 ? 'a' : 'b', 24);
        }

        return substr(bin2hex(random_bytes($length)), 0, $length);
    });
    try {
        $this->postJson('/api/v1/auth/register', ['name' => 'Generated Signup', 'email' => 'generated@example.test', 'password' => 'new-password-test', 'password_confirmation' => 'new-password-test'])->assertCreated();
    } finally {
        Str::createRandomStringsNormally();
    }
    $this->assertDatabaseHas('users', ['username' => 'user-'.str_repeat('b', 24), 'email' => 'generated@example.test']);
    $this->assertDatabaseHas('users', ['username' => 'user-'.str_repeat('a', 24), 'email' => 'prior@example.test']);
    expect($attempt)->toBeGreaterThanOrEqual(2);
});

it('still rejects duplicate email and invalid explicit usernames when username is optional', function (): void {
    Notification::fake();
    User::factory()->create(['email' => 'known@example.test']);
    $data = ['name' => 'Synthetic Signup', 'password' => 'new-password-test', 'password_confirmation' => 'new-password-test'];
    $this->postJson('/api/v1/auth/register', $data + ['email' => 'known@example.test'])->assertUnprocessable()->assertJsonValidationErrors('email');
    $this->postJson('/api/v1/auth/register', $data + ['email' => 'fresh@example.test', 'username' => ''])->assertUnprocessable()->assertJsonValidationErrors('username');
    $this->assertDatabaseMissing('users', ['email' => 'fresh@example.test']);
});

it('fails safely after five automatic username collisions without creating an account', function (): void {
    Notification::fake();
    User::factory()->create(['username' => 'user-'.str_repeat('a', 24), 'email' => 'prior@example.test']);
    $attempt = 0;
    Str::createRandomStringsUsing(function (int $length) use (&$attempt): string {
        if ($length === 24) {
            $attempt++;

            return str_repeat('a', 24);
        }

        return substr(bin2hex(random_bytes($length)), 0, $length);
    });
    try {
        $this->postJson('/api/v1/auth/register', ['name' => 'Generated Signup', 'email' => 'generated@example.test', 'password' => 'new-password-test', 'password_confirmation' => 'new-password-test'])
            ->assertServiceUnavailable()->assertJsonPath('message', 'Could not create the account. Please try again.');
    } finally {
        Str::createRandomStringsNormally();
    }
    expect($attempt)->toBe(5);
    expect(User::count())->toBe(1);
    $this->assertDatabaseMissing('users', ['email' => 'generated@example.test']);
    Notification::assertNothingSent();
});
