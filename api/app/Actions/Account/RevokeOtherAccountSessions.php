<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Services\Audit\AdministrationActivity;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class RevokeOtherAccountSessions
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly DatabaseSessions $sessions,
        private readonly RecoveryCodeRotation $rotation,
        private readonly AdministrationActivity $activity,
    ) {}

    public function execute(Request $request, User $user): void
    {
        DB::transaction(function () use ($request, $user): void {
            $locked = $this->portal->lockAuthorizedUser($request, $user);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
            // Revoke all other owned rows, including expired rows, but never another account.
            $this->sessions->revoke($locked, $request->session()->getId());
            $this->rotation->forgetUser($locked);
            $locked->forceFill(['remember_token' => Str::random(60)])->save();
            // In-flight sessions cannot restore an older credential proof.
            $locked->increment('auth_security_version');
            $this->activity->account($locked, 'sessions_revoked_others');
        });
        // Keep the currently proved device authenticated with the new fingerprint.
        $request->session()->regenerate(true);
        $this->portal->recordCredentialProof($request, $user->refresh());
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);
    }
}
