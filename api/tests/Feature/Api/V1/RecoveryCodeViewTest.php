<?php

use App\Models\User;
use App\Services\Auth\PortalSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

it('requires ordinary authenticated access and independent current password for account recovery code viewing', function (): void {
    $path = '/api/v1/account/recovery-codes/view';
    $this->postJson($path, ['current_password' => 'synthetic-password-only'])->assertUnauthorized();
    setForceMfaFixture(false);
    $user = User::factory()->create(['password' => Hash::make('synthetic-password-only')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'synthetic-password-only'])->assertOk();
    $this->postJson($path, ['current_password' => 'synthetic-password-only'])->assertStatus(409);
});

function recoveryViewFixture(): User
{
    $user = User::factory()->create(['password' => Hash::make('synthetic-password-only')]);
    $user->forceFill([
        'two_factor_secret' => encrypt(app(Google2FA::class)->generateSecretKey()),
        'two_factor_confirmed_at' => now(),
        'two_factor_recovery_codes' => encrypt(json_encode(['synthetic-used-code', 'synthetic-unused-code'], JSON_THROW_ON_ERROR)),
        'two_factor_recovery_code_total' => 2,
    ])->save();
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));

    return $user;
}

it('views only current unused synthetic account codes after independent password and records metadata without rotating credentials', function (): void {
    setForceMfaFixture(false);
    $actor = recoveryViewFixture();
    $other = recoveryViewFixture();
    $other->forceFill(['two_factor_recovery_codes' => encrypt(json_encode(['unrelated-synthetic-code'], JSON_THROW_ON_ERROR))])->save();
    $path = '/api/v1/account/recovery-codes/view';
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'synthetic-password-only'])->assertOk();
    $this->postJson($path, ['current_password' => 'synthetic-password-only'])->assertUnauthorized();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'synthetic-used-code'])->assertOk()->assertExactJson(['remaining' => 1, 'total' => 2]);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'synthetic-password-only'])->assertCreated();
    $oldCiphertext = $actor->fresh()->two_factor_recovery_codes;
    $proof = session('auth.password_confirmed_at');
    $this->postJson($path, ['current_password' => 'incorrect'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
    expect(DB::table('activity_log')->where('log_name', 'account')->count())->toBe(0);
    $this->postJson($path, ['current_password' => 'synthetic-password-only'])->assertOk()->assertExactJson(['codes' => ['synthetic-unused-code']])->assertHeader('Cache-Control', 'no-store, private');
    expect($actor->fresh()->two_factor_recovery_codes)->toBe($oldCiphertext);
    expect(session('auth.password_confirmed_at'))->toBe($proof);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'account', 'causer_id' => $actor->id, 'event' => 'recovery_codes_viewed']);
    $this->assertDatabaseMissing('activity_log', ['log_name' => 'account', 'causer_id' => $other->id]);
    $evidence = DB::table('activity_log')->where('log_name', 'account')->sole();
    expect(json_decode($evidence->attribute_changes, true))->toBe([])->and(json_decode($evidence->properties, true))->toBe([]);
    expect((bool) $evidence->activity_visible)->toBeFalse()->and((bool) $evidence->audit_visible)->toBeTrue();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertForbidden();
    $this->postJson($path, [])->assertUnprocessable()->assertHeader('Cache-Control', 'no-store, private');
    expect(DB::table('activity_log')->where('log_name', 'account')->count())->toBe(1);
});

it('rejects an unrelated target, query-string proof, and pending rotation without recording a view', function (): void {
    setForceMfaFixture(false);
    $actor = recoveryViewFixture();
    $other = recoveryViewFixture();
    $path = '/api/v1/account/recovery-codes/view';
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'synthetic-password-only'])->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'synthetic-used-code'])->assertOk();
    $this->postJson($path, ['current_password' => 'synthetic-password-only', 'user_id' => $other->id])->assertUnprocessable();
    $this->postJson($path.'?target=other', ['current_password' => 'synthetic-password-only'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'synthetic-password-only'])->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk();
    $this->postJson($path, ['current_password' => 'synthetic-password-only'])->assertStatus(409);
    expect(DB::table('activity_log')->where('log_name', 'account')->count())->toBe(0);
});

it('does not offer an active recovery-code view to a passwordless account', function (): void {
    setForceMfaFixture(false);
    $actor = recoveryViewFixture();
    DB::table('users')->where('id', $actor->id)->update(['password' => '']);
    $actor->refresh();
    $this->getJson('/api/v1/auth/session')->assertOk();
    $portal = app(PortalSession::class);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => $portal->credentialFingerprint($actor)]);
    $portal->recordFactorProof(request(), $actor);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->postJson('/api/v1/account/recovery-codes/view', ['current_password' => 'synthetic-password-only'])->assertForbidden();
    expect(DB::table('activity_log')->where('log_name', 'account')->count())->toBe(0);
});

it('requires the current live database browser session and does not persist a reusable reveal grant', function (): void {
    config(['session.driver' => 'database']);
    app('session')->forgetDrivers();
    app()->forgetInstance('session.store');
    setForceMfaFixture(false);
    $actor = recoveryViewFixture();
    $cookieName = (string) config('session.cookie');
    $path = '/api/v1/account/recovery-codes/view';
    $response = $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'synthetic-password-only'])->assertOk();
    $this->withCredentials()->withCookie($cookieName, $response->getCookie($cookieName)->getValue());
    $response = $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'synthetic-used-code'])->assertOk();
    $currentSession = $response->getCookie($cookieName)->getValue();
    $this->withCookie($cookieName, $currentSession);
    $this->postJson($path, ['current_password' => 'synthetic-password-only'])->assertOk()->assertExactJson(['codes' => ['synthetic-unused-code']]);
    expect(DB::table('activity_log')->where('log_name', 'account')->count())->toBe(1);
    DB::table('sessions')->where('id', $currentSession)->delete();
    auth()->forgetGuards();
    $this->withCookie($cookieName, $currentSession)->postJson($path, ['current_password' => 'synthetic-password-only'])->assertForbidden()->assertHeader('Cache-Control', 'no-store, private');
    expect(DB::table('activity_log')->where('log_name', 'account')->count())->toBe(1);
});

it('throttles repeated rejected view requests without issuing codes or audit events', function (): void {
    setForceMfaFixture(false);
    $actor = recoveryViewFixture();
    $path = '/api/v1/account/recovery-codes/view';
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'synthetic-password-only'])->assertOk();
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => 'synthetic-used-code'])->assertOk();
    for ($i = 0; $i < 3; $i++) {
        $this->postJson($path, ['current_password' => 'incorrect'])->assertUnprocessable()->assertJsonMissingPath('codes')->assertHeader('Cache-Control', 'no-store, private');
    }
    $this->postJson($path, ['current_password' => 'synthetic-password-only'])->assertStatus(429)->assertJsonMissingPath('codes')->assertHeader('Cache-Control', 'no-store, private');
    expect(DB::table('activity_log')->where('log_name', 'account')->count())->toBe(0);
});
