<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PasskeyCeremony;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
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
        $request->session()->put('auth.password_confirmed_at', now()->timestamp);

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
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $user->refresh();
            $this->ceremony->authorize($request, 'registration');
            $initial = ! $locked->hasPasskeysEnabled() && ! $this->portal->hasConfirmedFactor($locked);
            $passkey = $store($locked, $request->string('name')->toString(), $request->credential(), $options);
            if ($initial) {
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
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            $user->refresh();
            abort_unless(in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true), 403);
            $passkey = $locked->passkeys()->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if(! $this->portal->hasConfirmedFactor($locked) && $locked->passkeys()->count() < 2, 409, 'Keep at least one enrolled authentication factor.');
            $delete($locked, $passkey);
            if ((string) $request->session()->get('portal.passkey_proof') === (string) $passkey->id) {
                Auth::guard('web')->logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }
        });

        return response()->json(['status' => 'passkey-deleted']);
    }

    private function requireUser(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }
}
