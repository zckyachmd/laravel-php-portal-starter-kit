<?php

use App\Http\Controllers\Api\V1\AccountSessionController;
use App\Models\User;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use App\Support\CanonicalUserId;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Permission;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

function accountFixture(): User
{
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('account-test-secret')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));

    return $user;
}

it('persists scoped profile and preferences and guards email changes', function (): void {
    $user = accountFixture();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('id', (string) $user->id)->assertJsonPath('username', $user->username);
    $this->patchJson('/api/v1/account/profile', ['name' => 'Renamed', 'username' => $user->username, 'email' => $user->email])->assertOk()->assertJsonPath('name', 'Renamed');
    $this->getJson('/api/v1/account/preferences')->assertExactJson(['locale' => 'en', 'timezone' => 'Asia/Jakarta', 'appearance' => 'system', 'locale_locked' => false, 'timezone_locked' => false, 'default_locale' => 'en', 'default_timezone' => 'Asia/Jakarta', 'default_appearance' => 'system']);
    $this->patchJson('/api/v1/account/preferences', ['locale' => 'id', 'timezone' => 'Asia/Jakarta', 'appearance' => 'dark'])->assertExactJson(['locale' => 'id', 'timezone' => 'Asia/Jakarta', 'appearance' => 'dark', 'locale_locked' => false, 'timezone_locked' => false, 'default_locale' => 'en', 'default_timezone' => 'Asia/Jakarta', 'default_appearance' => 'system']);
    $this->patchJson('/api/v1/account/preferences', ['locale' => 'xx', 'timezone' => 'invalid-zone', 'appearance' => 'neon'])->assertUnprocessable();
    $this->patchJson('/api/v1/account/profile', ['name' => 'Renamed', 'username' => $user->username, 'email' => 'changed@example.test'])->assertStatus(423);
    Notification::fake();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'account-test-secret'])->assertCreated();
    $this->patchJson('/api/v1/account/profile', ['name' => 'Renamed', 'username' => $user->username, 'email' => 'changed@example.test'])->assertOk()->assertJsonPath('email_verified', true)->assertJsonPath('pending_email', 'changed@example.test')->assertJsonPath('email', $user->email);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/account/profile')->assertOk();
});

it('denies account information to users without explicit access', function (): void {
    setForceMfaFixture(false);
    $user = User::factory()->create();
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $this->getJson('/api/v1/account/profile')->assertForbidden();
    $this->getJson('/api/v1/account/sessions')->assertForbidden();
});

it('lists and revokes only active owned devices without exposing raw session IDs', function (): void {
    config(['session.driver' => 'database']);
    $user = accountFixture();
    $other = User::factory()->create();

    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'account-test-secret'])->assertOk();
    $current = session()->getId();
    $this->withCookie((string) config('session.cookie'), $current);
    foreach ([
        ['another-owned-session', $user->id, now()->timestamp],
        ['different-user-session', $other->id, now()->timestamp],
        ['expired-owned-session', $user->id, now()->subDays(2)->timestamp],
    ] as [$id, $owner, $time]) {
        DB::table('sessions')->insert([
            'id' => $id, 'user_id' => $owner, 'payload' => base64_encode(serialize([])),
            'last_activity' => $time, 'ip_address' => '127.0.0.1', 'user_agent' => 'Mozilla/5.0 (Macintosh) Chrome/120',
        ]);
    }
    $databaseSessions = app(DatabaseSessions::class);
    $ownId = $databaseSessions->opaqueId($user, 'another-owned-session');
    $foreignId = $databaseSessions->opaqueId($other, 'different-user-session');
    $response = $this->getJson('/api/v1/account/sessions')->assertOk()->assertJsonCount(2, 'sessions')->assertHeader('Cache-Control', 'no-store, private');
    expect($response->getContent())->not->toContain('another-owned-session', 'different-user-session', 'expired-owned-session');
    $this->deleteJson('/api/v1/account/sessions/'.$ownId)->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'account-test-secret'])->assertCreated();
    // The Laravel feature-test cookie simulation does not retain the browser
    // session id reliably across requests; exercise the current-id branch with
    // the actual session store passed to the controller.
    $request = Request::create('/api/v1/account/sessions/current', 'DELETE');
    $request->setLaravelSession(session()->driver());
    $currentId = $databaseSessions->opaqueId($user, $request->session()->getId());
    try {
        app(AccountSessionController::class)->destroy($request, $currentId);
        $this->fail('Current session must not be revoked via the device endpoint.');
    } catch (HttpException $exception) {
        expect($exception->getStatusCode())->toBe(409);
    }
    $this->deleteJson('/api/v1/account/sessions/invalid')->assertNotFound();
    $this->deleteJson('/api/v1/account/sessions/'.$foreignId)->assertNotFound();
    $rotation = app(RecoveryCodeRotation::class);
    $request->session()->setId($current);
    $rotation->stage($request, $user);
    $this->deleteJson('/api/v1/account/sessions/'.$ownId)->assertNoContent();
    $this->assertDatabaseHas('pending_recovery_rotations', ['user_id' => $user->id]);
    $request->session()->setId(str_repeat('d', 40));
    DB::table('sessions')->insert(['id' => str_repeat('d', 40), 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $rotation->stage($request, $user);
    $request->session()->setId($current);
    $this->deleteJson('/api/v1/account/sessions/'.$databaseSessions->opaqueId($user, str_repeat('d', 40)))->assertNoContent();
    $this->assertDatabaseMissing('pending_recovery_rotations', ['user_id' => $user->id]);
    $this->assertDatabaseMissing('sessions', ['id' => 'another-owned-session']);
    $this->assertDatabaseHas('sessions', ['id' => 'different-user-session']);
});

it('stores personal preferences separately and keeps username identity independent of verified email', function (): void {
    $user = accountFixture();
    $other = User::factory()->create(['username' => 'taken-name']);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)])->actingAs($user, 'web');
    $data = ['name' => $user->name, 'email' => $user->email];
    $this->patchJson('/api/v1/account/profile', $data + ['username' => 'TAKEN-NAME'])->assertUnprocessable()->assertJsonValidationErrors('username');
    $this->patchJson('/api/v1/account/profile', $data + ['username' => 'bad@name'])->assertUnprocessable()->assertJsonValidationErrors('username');
    $this->patchJson('/api/v1/account/profile', $data + ['username' => 'New.Handle'])->assertOk()->assertJsonPath('username', 'new.handle')->assertJsonPath('email', $user->email)->assertJsonPath('email_verified', true);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('user.username', 'new.handle')->assertJsonPath('state', 'authenticated');
    $this->patchJson('/api/v1/account/preferences', ['locale' => 'id', 'timezone' => 'UTC', 'appearance' => 'dark'])->assertOk();
    $this->assertDatabaseHas('user_preferences', ['user_id' => $user->id, 'locale' => 'id', 'timezone' => 'UTC', 'appearance' => 'dark']);
    expect($other->preferences->locale)->toBe('en');
    expect(Schema::hasColumns('users', ['locale', 'timezone', 'appearance']))->toBeFalse();
    $this->patchJson('/api/v1/account/preferences', ['locale' => 'en', 'timezone' => 'Asia/Jakarta', 'appearance' => 'light'])->assertOk();
    expect(DB::table('user_preferences')->where('user_id', $user->id)->count())->toBe(1);
});

it('normalizes direct model writes and cascades preferences when deleting a user', function (): void {
    $user = User::factory()->create(['username' => 'Canonical.User']);
    expect($user->fresh()->username)->toBe('canonical.user');
    $user->preferences()->create(['locale' => 'id', 'timezone' => 'UTC', 'appearance' => 'dark']);
    $user->delete();
    $this->assertDatabaseMissing('user_preferences', ['user_id' => $user->id]);
});

it('keeps canonical UUID and username stable when writing separate personal preferences', function (): void {
    $user = accountFixture();
    $user->forceFill(['username' => 'canonical-account'])->save();
    $id = $user->getKey();
    $handle = $user->getPasskeyUserHandle();
    $password = $user->getAuthPassword();
    $credential = app(PortalSession::class)->credentialFingerprint($user);
    $this->withSession(['portal.credential_proof' => $credential])->actingAs($user, 'web');

    $this->patchJson('/api/v1/account/preferences', ['locale' => 'id', 'timezone' => 'UTC', 'appearance' => 'dark'])->assertOk();
    $this->assertDatabaseHas('user_preferences', ['user_id' => $id, 'locale' => 'id', 'timezone' => 'UTC', 'appearance' => 'dark']);
    $this->assertDatabaseHas('users', ['id' => $id, 'username' => 'canonical-account', 'email' => $user->email]);
    expect(CanonicalUserId::valid($id))->toBeTrue()
        ->and(Schema::hasColumns('users', ['locale', 'timezone', 'appearance']))->toBeFalse()
        ->and($user->fresh()->getAuthPassword())->toBe($password)
        ->and($user->fresh()->getPasskeyUserHandle())->toBe($handle)
        ->and(app(PortalSession::class)->credentialFingerprint($user->fresh()))->toBe($credential);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('user.id', $id)->assertJsonPath('user.username', 'canonical-account')
        ->assertJsonPath('state', 'authenticated')->assertJsonMissingPath('user.passkey_user_handle');
});

it('ends other own sessions with fresh proof and preserves current and keeps other accounts and credentials intact', function (): void {
    config(['session.driver' => 'database']);
    $user = accountFixture();
    $other = User::factory()->create();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'account-test-secret'])->assertOk();
    $current = session()->getId();
    $this->withCookie((string) config('session.cookie'), $current);
    foreach ([
        ['all-owned-session', $user->id, now()->timestamp],
        ['all-expired-owned', $user->id, now()->subDays(2)->timestamp],
        ['all-foreign-session', $other->id, now()->timestamp],
    ] as [$id, $owner, $time]) {
        DB::table('sessions')->insert(['id' => $id, 'user_id' => $owner, 'payload' => base64_encode(serialize([])), 'last_activity' => $time]);
    }
    $original = $user->fresh();
    $fingerprint = app(PortalSession::class)->credentialFingerprint($original);
    $this->postJson('/api/v1/account/sessions/revoke-others')->assertStatus(423);
    $this->assertDatabaseHas('sessions', ['id' => 'all-owned-session']);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'account-test-secret'])->assertCreated();
    $this->postJson('/api/v1/account/sessions/revoke-others', ['user_id' => $other->id])->assertUnprocessable();
    $this->assertDatabaseHas('sessions', ['id' => 'all-foreign-session']);
    $request = Request::create('/api/v1/account/sessions/revoke-others', 'POST');
    $request->setLaravelSession(session()->driver());
    $request->session()->setId($current);
    app(RecoveryCodeRotation::class)->stage($request, $user);
    $request->session()->put(['portal.passkey_ceremony' => [], 'passkey.verification_options' => [], 'passkey.registration_options' => []]);
    $beforeRotation = $request->session()->getId();
    $this->postJson('/api/v1/account/sessions/revoke-others')->assertNoContent();
    $this->assertDatabaseMissing('pending_recovery_rotations', ['user_id' => $user->id]);
    expect(session()->getId())->not->toBe($beforeRotation);
    foreach (['auth.password_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options'] as $key) {
        expect(session()->exists($key))->toBeFalse();
    }
    expect(DB::table('activity_log')->where('causer_id', $user->id)->where('event', 'sessions_revoked_others')->count())->toBe(1);
    $this->assertDatabaseMissing('sessions', ['id' => 'all-owned-session']);
    $this->assertDatabaseMissing('sessions', ['id' => 'all-expired-owned']);
    $this->assertDatabaseHas('sessions', ['id' => session()->getId(), 'user_id' => $user->id]);
    $this->assertDatabaseHas('sessions', ['id' => 'all-foreign-session']);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'account', 'causer_id' => $user->id, 'event' => 'sessions_revoked_others']);
    $updated = $user->fresh();
    expect($updated->auth_security_version)->toBe($original->auth_security_version + 1);
    expect($updated->getAuthPassword())->toBe($original->getAuthPassword());
    expect($updated->getRememberToken())->not->toBe($original->getRememberToken());
    expect(app(PortalSession::class)->credentialFingerprint($updated))->not->toBe($fingerprint);
    $rotated = session()->getId();
    $this->withCookie((string) config('session.cookie'), $rotated);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/account/sessions')->assertOk()->assertJsonCount(1, 'sessions');
    // Feature-test cookie simulation changes the session ID on subsequent requests.
    // Check the current-device projection using the actual rotated session from the action.
    $request = Request::create('/api/v1/account/sessions', 'GET');
    $request->setLaravelSession(session()->driver());
    $request->session()->setId($rotated);
    expect(app(AccountSessionController::class)->index($request)->getData(true)['sessions'][0]['current'])->toBeTrue();
    $this->postJson('/api/v1/account/sessions/revoke-others')->assertStatus(423);
});

it('rejects stale proof under the user lock without deleting sessions or recording success', function (bool $all): void {
    config(['session.driver' => 'database']);
    $user = accountFixture();
    $this->actingAs($user, 'web')->withSession([
        'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user),
        'auth.password_confirmed_at' => now()->timestamp,
    ]);
    $request = Request::create('/api/v1/account/sessions', $all ? 'POST' : 'DELETE');
    $request->setLaravelSession(session()->driver());
    DB::table('sessions')->insert(['id' => 'owned-device', 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $id = app(DatabaseSessions::class)->opaqueId($user, 'owned-device');
    DB::table('users')->where('id', $user->id)->increment('auth_security_version');

    $controller = app(AccountSessionController::class);
    try {
        $all ? $controller->revokeOthers($request) : $controller->destroy($request, $id);
        $this->fail('Stale proof must be rejected.');
    } catch (HttpException $exception) {
        expect($exception->getStatusCode())->toBe(403);
    }
    $this->assertDatabaseHas('sessions', ['id' => 'owned-device']);
    $this->assertDatabaseMissing('activity_log', ['causer_id' => $user->id, 'event' => 'sessions_revoked_others']);
})->with([false, true]);

it('rolls back revocation when mandatory audit fails', function (): void {
    config(['session.driver' => 'database', 'activitylog.enabled' => false]);
    $user = accountFixture();
    $this->actingAs($user, 'web')->withSession([
        'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user),
        'auth.password_confirmed_at' => now()->timestamp,
    ]);
    DB::table('sessions')->insert(['id' => 'owned-device', 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $current = session()->getId();

    $request = Request::create('/api/v1/account/sessions/revoke-others', 'POST');
    $request->setLaravelSession(session()->driver());
    expect(fn () => app(AccountSessionController::class)->revokeOthers($request))
        ->toThrow(LogicException::class, 'Mandatory activity recording is unavailable.');

    $this->assertDatabaseHas('sessions', ['id' => 'owned-device']);
    expect($user->fresh()->auth_security_version)->toBe($user->auth_security_version);
    expect(session()->getId())->toBe($current);
    $this->assertDatabaseMissing('activity_log', ['causer_id' => $user->id, 'event' => 'sessions_revoked_others']);
});
