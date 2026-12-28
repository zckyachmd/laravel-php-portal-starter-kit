<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\DatabaseSessions;
use App\Auth\PasskeyCeremony;
use App\Auth\PasswordRules;
use App\Auth\PendingEmailChange;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\DisableTwoFactorAuthentication;
use Laravel\Fortify\Actions\GenerateNewRecoveryCodes;
use Laravel\Fortify\Events\PasswordUpdatedViaController;

final class AccountSecurityController
{
    public function __construct(private readonly PortalSession $portal, private readonly DatabaseSessions $sessions) {}

    public function regenerateRecoveryCodes(Request $request, GenerateNewRecoveryCodes $generate): JsonResponse
    {
        $user = $this->requireUser();
        $codes = DB::transaction(function () use ($request, $user, $generate): array {
            $locked = $this->lockAuthorizedUser($request, $user);
            abort_unless($this->portal->hasConfirmedFactor($locked), 409, 'No confirmed authenticator is enrolled.');
            abort_if($request->session()->has('portal.recovery_pending'), 409, 'Complete current recovery-code setup first.');
            $generate($locked);
            $locked->recordRecoveryCodeSet();

            return $locked->recoveryCodes();
        });
        $request->session()->forget('auth.password_confirmed_at');
        $request->session()->regenerate(true);

        return response()->json($codes);
    }

    public function disableTotp(Request $request, DisableTwoFactorAuthentication $disable, PasskeyCeremony $ceremony): Response
    {
        $user = $this->requireUser();
        DB::transaction(function () use ($request, $user, $disable, $ceremony): void {
            $locked = $this->lockAuthorizedUser($request, $user);
            abort_unless($this->portal->hasConfirmedFactor($locked), 409, 'No confirmed authenticator is enrolled.');
            abort_if($request->session()->has('portal.recovery_pending'), 409, 'Complete current recovery-code setup first.');
            abort_unless($this->portal->canDisableTotp($locked), 409, 'Keep at least one eligible authentication factor.');
            if ($locked->hasPasskeysEnabled()) {
                $ceremony->configure();
            }
            $this->sessions->revoke($locked, $request->session()->getId());
            $disable($locked);
            $locked->forceFill(['two_factor_recovery_code_total' => null])->save();
            // Invalidate stale in-flight sessions as well as rows already in storage.
            $locked->increment('auth_security_version');
            $user->refresh();
        });
        // Rotate the current, freshly proved session instead of treating an
        // intentional self-service change like a stale or compromised session.
        // PortalSession still requires a passkey if that remaining factor is
        // enrolled but has not been proved on this device.
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user);
        $request->session()->forget(['portal.factor_proof', 'auth.password_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);

        return response()->noContent();
    }

    public function changePassword(Request $request): Response
    {
        $user = $this->requireUser();
        $validated = $request->validate([
            'current_password' => ['required', 'string', 'current_password:web'],
            'password' => [...PasswordRules::newPassword(), 'different:current_password'],
        ]);
        DB::transaction(function () use ($request, $user, $validated): void {
            $locked = $this->lockAuthorizedUser($request, $user);
            if (! Hash::check($validated['current_password'], $locked->getAuthPassword())) {
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }
            $this->sessions->revoke($locked, $request->session()->getId());
            Password::broker()->deleteToken($locked);
            $locked->forceFill(['password' => $validated['password'], 'remember_token' => Str::random(60), ...PendingEmailChange::clearFields()])->save();
            $user->refresh();
        });
        event(new PasswordUpdatedViaController($user));
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user);
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);

        return response()->noContent();
    }

    private function requireUser(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }

    private function lockAuthorizedUser(Request $request, User $user): User
    {
        $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
        $user->refresh();
        abort_unless($this->portal->state($request) === 'authenticated'
            && $this->portal->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 403);

        return $locked;
    }
}
