<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PasskeyCeremony;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Laravel\Fortify\Actions\DisableTwoFactorAuthentication;

final class DisableAccountTotp
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly DatabaseSessions $sessions,
        private readonly DisableTwoFactorAuthentication $disable,
        private readonly PasskeyCeremony $ceremony,
        private readonly RecoveryCodeRotation $rotation,
    ) {}

    public function execute(Request $request, User $user): void
    {
        DB::transaction(function () use ($request, $user): void {
            AccessMutationLock::acquire();
            $locked = $this->portal->lockAuthorizedUser($request, $user);
            abort_unless($this->portal->hasConfirmedFactor($locked), 409, 'No confirmed authenticator is enrolled.');
            abort_if($request->session()->has('portal.recovery_pending'), 409, 'Complete current recovery-code setup first.');
            abort_unless($this->portal->canDisableTotp($locked), 409, 'Keep at least one eligible authentication factor.');
            if ($locked->hasPasskeysEnabled()) {
                $this->ceremony->configure();
                // Preserve the explicitly retained factor when removing the authenticator.
                $locked->forceFill(['passkey_factor_required' => true])->save();
            }
            $this->sessions->revoke($locked, $request->session()->getId());
            ($this->disable)($locked);
            $this->rotation->forgetUser($locked);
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
    }
}
