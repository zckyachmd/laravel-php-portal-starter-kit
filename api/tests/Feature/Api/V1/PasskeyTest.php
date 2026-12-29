<?php

use App\Installation\ProductProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(true);
});

function passkeyB64(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

/** Synthetic authenticator only: generate independently signed WebAuthn fixtures. */
function syntheticRegistration(array $options, OpenSSLAsymmetricKey $key, string $id): array
{
    $details = openssl_pkey_get_details($key);
    $ec = $details['ec'];
    // EC2 public COSE key: kty=EC2, alg=ES256, crv=P-256, x, y.
    $cose = hex2bin('a5010203262001215820').str_pad($ec['x'], 32, chr(0), STR_PAD_LEFT)
        .hex2bin('225820').str_pad($ec['y'], 32, chr(0), STR_PAD_LEFT);
    $authData = hash('sha256', $options['rp']['id'], true).chr(0x45).pack('N', 0)
        .str_repeat(chr(0), 16).pack('n', strlen($id)).$id.$cose;
    // CBOR none attestation statement, empty map, authData byte string.
    $attestation = hex2bin('a363666d74646e6f6e656761747453746d74a068617574684461746158')
        .chr(strlen($authData)).$authData;
    $clientData = json_encode(['type' => 'webauthn.create', 'challenge' => $options['challenge'],
        'origin' => 'https://portal.example.test', 'crossOrigin' => false], JSON_THROW_ON_ERROR);

    return ['id' => passkeyB64($id), 'rawId' => passkeyB64($id), 'type' => 'public-key',
        'response' => ['clientDataJSON' => passkeyB64($clientData), 'attestationObject' => passkeyB64($attestation)]];
}

function syntheticAssertion(array $options, OpenSSLAsymmetricKey $key, string $id, string $handle, int $counter, int $flags = 0x05, string $origin = 'https://portal.example.test'): array
{
    $clientData = json_encode(['type' => 'webauthn.get', 'challenge' => $options['challenge'],
        'origin' => $origin, 'crossOrigin' => false], JSON_THROW_ON_ERROR);
    $authData = hash('sha256', $options['rpId'], true).chr($flags).pack('N', $counter);
    openssl_sign($authData.hash('sha256', $clientData, true), $signature, $key, OPENSSL_ALGO_SHA256);

    return ['id' => passkeyB64($id), 'rawId' => passkeyB64($id), 'type' => 'public-key',
        'response' => ['clientDataJSON' => passkeyB64($clientData), 'authenticatorData' => passkeyB64($authData),
            'signature' => passkeyB64($signature), 'userHandle' => $handle]];
}

function enablePasskeyTestOrigin(): void
{
    config(['portal.passkeys_enabled' => true, 'app.url' => 'https://portal.example.test',
        'passkeys.relying_party_id' => 'portal.example.test', 'passkeys.allowed_origins' => ['https://portal.example.test']]);
}

it('advertises passkeys only with one valid trusted deployment origin', function (): void {
    enablePasskeyTestOrigin();
    $this->getJson('/api/v1/auth/options')->assertOk()->assertJsonPath('passkeys_enabled', true);
    foreach ([
        ['portal.passkeys_enabled' => false],
        ['app.url' => 'http://portal.example.test'],
        ['app.url' => 'https://portal.example.test/path'],
        ['passkeys.relying_party_id' => 'other.example.test'],
        ['passkeys.allowed_origins' => ['https://other.example.test']],
        ['passkeys.allowed_origins' => ['https://portal.example.test', 'https://other.example.test']],
        ['passkeys.user_handle_secret' => ''],
        ['passkeys.guard' => 'other'],
        ['passkeys.timeout' => 0],
    ] as $invalid) {
        $previous = [];
        foreach ($invalid as $key => $value) {
            $previous[$key] = config($key);
        }
        config($invalid);
        $this->getJson('/api/v1/auth/options')->assertOk()->assertJsonPath('passkeys_enabled', false);
        $this->getJson('/api/v1/auth/passkeys/login/options')->assertForbidden();
        config($previous);
        $this->travel(1)->minutes();
    }
    config(['app.url' => 'http://localhost:5173', 'passkeys.relying_party_id' => 'localhost',
        'passkeys.allowed_origins' => ['http://localhost:5173']]);
    $this->getJson('/api/v1/auth/options')->assertOk()->assertJsonPath('passkeys_enabled', true);
    $this->getJson('/api/v1/auth/passkeys/login/options')->assertOk()->assertJsonPath('options.rpId', 'localhost');
});

it('fails closed by default and exposes single use UV-required options only when enabled', function (): void {
    $this->getJson('/api/v1/auth/passkeys/login/options')->assertForbidden()->assertHeader('Cache-Control', 'no-store, private');
    enablePasskeyTestOrigin();
    $this->getJson('/api/v1/auth/passkeys/login/options')->assertOk()->assertJsonPath('options.userVerification', 'required')
        ->assertJsonPath('options.rpId', 'portal.example.test')->assertHeader('Cache-Control', 'no-store, private');
    $old = session()->only(['portal.passkey_ceremony', 'passkey.verification_options']);
    $this->postJson('/api/v1/auth/passkeys/login', [])->assertUnprocessable();
    // Simulate a concurrent request writing a previously read session snapshot.
    $this->withSession($old)->postJson('/api/v1/auth/passkeys/login', [])->assertUnprocessable()
        ->assertJsonPath('errors.credential.0', 'Passkey session expired. Please try again.');
    $this->getJson('/api/v1/auth/passkeys/login/options')->assertOk();
    $this->travel(61)->seconds();
    $this->postJson('/api/v1/auth/passkeys/login', [])->assertUnprocessable();
    expect(session()->has('portal.passkey_ceremony'))->toBeFalse();
});

it('verifies genuine synthetic EC registration and assertions, not credential existence', function (): void {
    enablePasskeyTestOrigin();
    $user = User::factory()->create(['password' => Hash::make('passkey-test-password')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $key = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
    expect($key)->toBeInstanceOf(OpenSSLAsymmetricKey::class);
    $id = random_bytes(24);
    $login = ['identifier' => $user->email, 'password' => 'passkey-test-password'];

    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->getJson('/api/v1/auth/user/passkeys/options')->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $options = $this->getJson('/api/v1/auth/user/passkeys/options')->assertOk()
        ->assertJsonPath('options.authenticatorSelection.userVerification', 'required')->json('options');
    $registration = syntheticRegistration($options, $key, $id);
    $new = $this->postJson('/api/v1/auth/user/passkeys', ['name' => 'Synthetic security device', 'credential' => $registration])
        ->assertOk()->assertJsonPath('status', 'passkey-registered')->json('id');
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/account/passkeys')->assertOk()->assertJsonPath('passkeys.0.id', $new)
        ->assertJsonMissingPath('passkeys.0.credential')->assertJsonMissingPath('passkeys.0.credential_id');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $this->deleteJson('/api/v1/account/passkeys/'.$new)->assertStatus(409);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();

    // Password sign-in by itself cannot inherit factor proof or enroll a replacement.
    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'passkey_challenge_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $this->getJson('/api/v1/auth/user/passkeys/options')->assertForbidden();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertForbidden();
    config(['passkeys.relying_party_id' => 'invalid.example.test']);
    $this->getJson('/api/v1/auth/options')->assertJsonPath('passkeys_enabled', false);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'passkey_challenge_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/auth/passkeys/confirm/options')->assertForbidden();
    $this->getJson('/api/v1/access')->assertForbidden();
    expect($user->passkeys()->count())->toBe(1);
    config(['passkeys.relying_party_id' => 'portal.example.test']);
    $this->travel(1)->minutes();
    $options = $this->getJson('/api/v1/auth/passkeys/confirm/options')->assertOk()->json('options');
    $assertion = syntheticAssertion($options, $key, $id, passkeyB64($user->getPasskeyUserHandle()), 1);
    $this->postJson('/api/v1/auth/passkeys/confirm', ['credential' => $assertion])->assertOk()->assertExactJson(['redirect' => '/']);
    $this->getJson('/api/v1/access')->assertOk();
    $this->postJson('/api/v1/auth/passkeys/confirm', ['credential' => $assertion])->assertUnprocessable();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();

    // User presence without verification and wrong origin cannot satisfy MFA.
    $options = $this->getJson('/api/v1/auth/passkeys/login/options')->assertOk()->json('options');
    $this->postJson('/api/v1/auth/passkeys/login', ['credential' => syntheticAssertion($options, $key, $id, passkeyB64($user->getPasskeyUserHandle()), 2, 0x01)])->assertUnprocessable();
    $options = $this->getJson('/api/v1/auth/passkeys/login/options')->assertOk()->json('options');
    $this->postJson('/api/v1/auth/passkeys/login', ['credential' => syntheticAssertion($options, $key, $id, passkeyB64($user->getPasskeyUserHandle()), 2, 0x05, 'https://evil.example.test')])->assertUnprocessable();
    $options = $this->getJson('/api/v1/auth/passkeys/login/options')->assertOk()->json('options');
    $wrongKey = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
    $this->postJson('/api/v1/auth/passkeys/login', ['credential' => syntheticAssertion($options, $wrongKey, $id, passkeyB64($user->getPasskeyUserHandle()), 2)])->assertUnprocessable();
    $options = $this->getJson('/api/v1/auth/passkeys/login/options')->assertOk()->json('options');
    $this->postJson('/api/v1/auth/passkeys/login', ['credential' => syntheticAssertion($options, $key, $id, passkeyB64($user->getPasskeyUserHandle()), 2), 'remember' => true])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');

    // An additional credential allows deleting the active one, invalidating its proof.
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $other = User::factory()->create();
    $foreign = $other->passkeys()->create(['name' => 'Foreign policy fixture', 'credential_id' => passkeyB64(random_bytes(24)), 'credential' => []]);
    $this->deleteJson('/api/v1/account/passkeys/'.$foreign->id)->assertNotFound();
    $options = $this->getJson('/api/v1/auth/user/passkeys/options')->assertOk()->json('options');
    $secondKey = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
    $secondId = random_bytes(24);
    $second = $this->postJson('/api/v1/auth/user/passkeys', ['name' => 'Another synthetic device', 'credential' => syntheticRegistration($options, $secondKey, $secondId)])->assertOk()->json('id');
    $this->deleteJson('/api/v1/account/passkeys/'.$new)->assertOk()->assertExactJson(['status' => 'passkey-deleted']);
    expect($user->passkeys()->whereKey($second)->exists())->toBeTrue();
    expect($other->passkeys()->whereKey($foreign->id)->exists())->toBeTrue();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    $this->getJson('/api/v1/access')->assertUnauthorized();
});

it('keeps a passkey-authenticated account shell during TOTP enrollment and safely disables TOTP with the proved passkey retained', function (): void {
    enablePasskeyTestOrigin();
    $user = User::factory()->create(['password' => Hash::make('passkey-account-password')]);
    $user->givePermissionTo(Permission::findOrCreate('admin.console.enter', 'web'));
    $key = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
    $id = random_bytes(24);
    $password = ['password' => 'passkey-account-password'];
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, ...$password])->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', $password)->assertCreated();
    $options = $this->getJson('/api/v1/auth/user/passkeys/options')->assertOk()->json('options');
    $this->postJson('/api/v1/auth/user/passkeys', ['name' => 'Synthetic account authenticator', 'credential' => syntheticRegistration($options, $key, $id)])->assertOk();

    $this->postJson('/api/v1/auth/user/confirm-password', $password)->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/account/security')->assertJsonPath('totp_recovery_pending', true)->assertJsonPath('can_disable_totp', false);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes')->assertStatus(409);
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->assertJsonCount(8);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertNoContent();
    $this->getJson('/api/v1/account/security')->assertJsonPath('totp_recovery_pending', false)->assertJsonPath('can_disable_totp', true)->assertJsonPath('totp_disable_requires_passkey_confirmation', false);
    $this->getJson('/api/v1/access')->assertOk();
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(423);

    $this->travel(1)->minutes();
    $this->postJson('/api/v1/auth/user/confirm-password', $password)->assertCreated();
    $beforeSession = session()->getId();
    $beforeToken = session()->token();
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertNoContent();
    expect(session()->getId())->not->toBe($beforeSession);
    expect(session()->token())->not->toBe($beforeToken);
    $this->getJson('/api/v1/access')->assertOk();
    $this->getJson('/api/v1/account/security')->assertJsonPath('totp_enabled', false);
    expect($user->fresh()->auth_security_version)->toBe(1);
    expect($user->fresh()->two_factor_secret)->toBeNull();
    expect($user->passkeys()->count())->toBe(1);

    // Re-enroll with the established passkey; subsequently sign in by TOTP only.
    $this->travel(1)->minutes();
    $this->postJson('/api/v1/auth/user/confirm-password', $password)->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertOk();
    $codes = $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->json();
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertNoContent();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, ...$password])->assertExactJson(['two_factor' => true]);
    $this->postJson('/api/v1/auth/two-factor-challenge', ['recovery_code' => $codes[0]])->assertOk()->assertExactJson(['remaining' => 7, 'total' => 8]);
    $this->travel(1)->minutes();
    $this->postJson('/api/v1/auth/user/confirm-password', $password)->assertCreated();
    config(['portal.passkeys_enabled' => false]);
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertStatus(409);
    config(['portal.passkeys_enabled' => true]);
    $this->getJson('/api/v1/account/security')->assertJsonPath('totp_disable_requires_passkey_confirmation', true);
    $beforeSession = session()->getId();
    $beforeToken = session()->token();
    $this->deleteJson('/api/v1/auth/user/two-factor-authentication')->assertNoContent();
    expect(session()->getId())->not->toBe($beforeSession);
    expect(session()->token())->not->toBe($beforeToken);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'passkey_challenge_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
    $options = $this->getJson('/api/v1/auth/passkeys/confirm/options')->assertOk()->json('options');
    $this->postJson('/api/v1/auth/passkeys/confirm', [
        'credential' => syntheticAssertion($options, $key, $id, passkeyB64($user->getPasskeyUserHandle()), 1),
    ])->assertOk();
    $this->getJson('/api/v1/access')->assertOk();
    expect($user->fresh()->auth_security_version)->toBe(2);
    expect($user->fresh()->two_factor_secret)->toBeNull();
    expect($user->passkeys()->count())->toBe(1);
});

it('allows a freshly verified enrolled passkey to confirm a global policy update without changing enrolled factors', function (): void {
    enablePasskeyTestOrigin();
    $user = User::factory()->create(['password' => Hash::make('policy-passkey-password')]);
    $user->givePermissionTo([
        Permission::findOrCreate('admin.console.enter', 'web'),
        Permission::findByName('settings.authentication.view', 'web'),
        Permission::findByName('settings.authentication.manage', 'web'),
    ]);
    $key = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
    expect($key)->toBeInstanceOf(OpenSSLAsymmetricKey::class);
    $id = random_bytes(24);
    $login = ['identifier' => $user->email, 'password' => 'policy-passkey-password'];

    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => $login['password']])->assertCreated();
    $registration = $this->getJson('/api/v1/auth/user/passkeys/options')->assertOk()->json('options');
    $this->postJson('/api/v1/auth/user/passkeys', ['name' => 'Synthetic policy authenticator', 'credential' => syntheticRegistration($registration, $key, $id)])->assertOk();
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1])->assertStatus(423);
    $options = $this->getJson('/api/v1/auth/passkeys/confirm/options')->assertOk()->json('options');
    $this->postJson('/api/v1/auth/passkeys/confirm', ['credential' => syntheticAssertion($options, $key, $id, passkeyB64($user->getPasskeyUserHandle()), 1)])->assertOk();
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1])->assertOk()->assertJsonPath('force_mfa', false)->assertJsonPath('version', 2)->assertJsonPath('rules', [])->assertJsonPath('teams_mode', ProductProfile::TEAMS_MODE->value);
    expect($user->passkeys()->count())->toBe(1);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'passkey_challenge_required')->assertJsonPath('mfa_required', false);
});
