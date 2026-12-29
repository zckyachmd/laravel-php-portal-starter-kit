<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\DatabaseSessions;
use App\Auth\PasskeyCeremony;
use App\Auth\PortalSession;
use App\Auth\RecoveryCodeRotation;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passkeys\Actions\DeletePasskey;
use Laravel\Passkeys\Actions\GenerateRegistrationOptions;
use Laravel\Passkeys\Actions\GenerateVerificationOptions;
use Laravel\Passkeys\Actions\StorePasskey;
use Laravel\Passkeys\Actions\VerifyPasskey;
use Laravel\Passkeys\Exceptions\InvalidPasskeyException;
use Laravel\Passkeys\Http\Requests\PasskeyRegistrationRequest;
use Laravel\Passkeys\Http\Requests\PasskeyVerificationRequest;
use Laravel\Passkeys\Passkey;
use Laravel\Passkeys\Passkeys;
use Laravel\Passkeys\Support\WebAuthn;

final class PasskeyController
{
    public function __construct(private readonly PortalSession $portal, private readonly PasskeyCeremony $ceremony) {}

    public function loginOptions(Request $request, GenerateVerificationOptions $generate): JsonResponse
    {
        return $this->verificationOptions($request, $generate);
    }

    public function confirmOptions(Request $request, GenerateVerificationOptions $generate): JsonResponse
    {
        return $this->verificationOptions($request, $generate, $this->requireUser());
    }

    private function verificationOptions(Request $request, GenerateVerificationOptions $generate, ?User $user = null): JsonResponse
    {
        $options = $generate($user);
        $request->session()->put('passkey.verification_options', WebAuthn::toJson($options));

        return response()->json(['options' => WebAuthn::toBrowserArray($options)]);
    }

    public function login(PasskeyVerificationRequest $request, VerifyPasskey $verify): JsonResponse
    {
        $passkey = $verify($request->credential(), $request->verificationOptions());
        $user = $passkey->user;
        if (! $user instanceof User || ! $user->isActive() || ! Passkeys::allowsLogin($request, $passkey) || ! $user->recordSignIn()) {
            throw InvalidPasskeyException::make(__('Unable to sign in with this account.'));
        }
        $request->session()->invalidate();
        Auth::guard('web')->login($user, false);
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user);
        $this->portal->recordPasskeyProof($request, $passkey);

        return response()->json(['redirect' => '/']);
    }

    public function confirm(PasskeyVerificationRequest $request, VerifyPasskey $verify): JsonResponse
    {
        $user = $this->requireUser();
        $passkey = $verify($request->credential(), $request->verificationOptions(), $user);
        $request->session()->regenerate(true);
        $this->portal->recordPasskeyProof($request, $passkey);
        $request->session()->put(['auth.password_confirmed_at' => now()->timestamp, 'portal.passkey_confirmed_at' => now()->timestamp]);

        return response()->json(['redirect' => '/']);
    }

    public function registrationOptions(Request $request, GenerateRegistrationOptions $generate): JsonResponse
    {
        $options = $generate($this->requireUser());
        $request->session()->put('passkey.registration_options', WebAuthn::toJson($options));

        return response()->json(['options' => WebAuthn::toBrowserArray($options)]);
    }

    public function register(PasskeyRegistrationRequest $request, StorePasskey $store): JsonResponse
    {
        $user = $this->requireUser();
        $options = $request->registrationOptions();
        $passkey = DB::transaction(function () use ($user, $request, $store, $options): Passkey {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $user->refresh();
            $this->ceremony->authorize($request, 'registration');
            $initial = ! $locked->hasPasskeysEnabled() && ! $this->portal->hasConfirmedFactor($locked);
            if ($initial && $this->portal->state($request) === 'mfa_enrollment_required') {
                $locked->forceFill(['passkey_factor_required' => true])->save();
            }
            $passkey = $store($locked, $request->string('name')->toString(), $request->credential(), $options);
            if ($initial) {
                $user->refresh();
                $this->portal->recordPasskeyProof($request, $passkey);
                $request->session()->forget('auth.password_confirmed_at');
                $request->session()->regenerate(true);
            }

            return $passkey;
        });

        return response()->json(['status' => 'passkey-registered', 'id' => (string) $passkey->id, 'name' => $passkey->name]);
    }

    public function index(): JsonResponse
    {
        $this->ceremony->configure();
        $passkeys = $this->requireUser()->passkeys()->orderByDesc('created_at')->get()->map(fn (Passkey $passkey): array => [
            'id' => (string) $passkey->id,
            'name' => $passkey->name,
            'created_at' => $passkey->created_at?->toISOString(),
            'last_used_at' => $passkey->last_used_at?->toISOString(),
        ])->values()->all();

        return response()->json(['passkeys' => $passkeys]);
    }

    public function destroy(Request $request, string $id, DeletePasskey $delete): JsonResponse
    {
        $this->ceremony->configure();
        $user = $this->requireUser();
        DB::transaction(function () use ($user, $request, $id, $delete): void {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $user->refresh();
            abort_unless(in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true), 403);
            $passkey = $locked->passkeys()->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if($locked->passkeys()->count() < 2 && (blank($locked->getAuthPassword())
                || (! $this->portal->hasConfirmedFactor($locked) && $this->portal->requiresEnrolledPasskey($locked))), 409, 'Keep at least one eligible authentication method.');
            $delete($locked, $passkey);
            if ((string) $request->session()->get('portal.passkey_proof') === (string) $passkey->id) {
                Auth::guard('web')->logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }
        });

        return response()->json(['status' => 'passkey-deleted']);
    }

    public function useAlternativeSignIn(Request $request, DatabaseSessions $sessions): Response
    {
        abort_unless($request->all() === [], 422, 'This action does not accept account or credential identifiers.');
        $this->ceremony->configure();
        $user = $this->requireUser();
        DB::transaction(function () use ($request, $user, $sessions): void {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $user->refresh();
            abort_unless(in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true)
                && hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            abort_unless($this->portal->canConvertPasskeyPurpose($locked), 409, 'This account must retain its current authentication requirement.');
            $confirmed = $request->session()->get('portal.passkey_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300
                && $this->portal->validPasskeyProof($request, $locked), 423, 'Fresh passkey verification is required.');
            $sessions->revoke($locked, $request->session()->getId());
            app(RecoveryCodeRotation::class)->forgetUser($locked);
            $locked->forceFill(['passkey_factor_required' => false, 'remember_token' => Str::random(60)])->save();
            $locked->increment('auth_security_version');
            DB::table('account_security_event_audit')->insert([
                'id' => (string) Str::uuid7(),
                'actor_user_id' => $locked->getKey(),
                'event' => 'passkey_alternative_enabled',
                'created_at' => now(),
            ]);
        });
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user->refresh());
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);

        return response()->noContent();
    }

    private function requireUser(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }
}
