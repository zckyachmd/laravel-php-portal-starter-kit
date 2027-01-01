<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Access\RegistrationDefaultAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\CanonicalUserId;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Passkeys\Passkey;

final class PortalSession
{
    public const ENTRY_PERMISSION = 'admin.console.enter';

    public function user(): ?User
    {
        $user = Auth::guard('web')->user();

        return $user instanceof User ? $user : null;
    }

    public function mfaRequired(?User $user = null): bool
    {
        $user ??= $this->user();

        return app(MfaPolicyRules::class)->requires($user)
            || ($user !== null && app(RegistrationDefaultAccess::class)->prospectiveMfa($user));
    }

    public function requireActiveAuthenticator(Request $request, User $user): void
    {
        abort_unless($this->hasConfirmedFactor($user), 409, 'No confirmed authenticator is enrolled.');
        abort_if($request->session()->has('portal.recovery_pending'), 409, 'Complete current recovery-code setup first.');
    }

    public function hasConfirmedFactor(User $user): bool
    {
        return filled($user->two_factor_secret) && $user->two_factor_confirmed_at !== null;
    }

    public function ownsTotpEnrollment(Request $request, User $user): bool
    {
        $token = $request->session()->get('portal.enrollment_token');
        $owner = $user->two_factor_enrollment_owner;

        return is_string($token) && is_string($owner) && filled($user->two_factor_secret)
            && ! $this->hasConfirmedFactor($user) && hash_equals($owner, hash('sha256', $token));
    }

    public function hasVerifiedTotpEnrollment(Request $request, User $user): bool
    {
        return $this->ownsTotpEnrollment($request, $user) && $user->two_factor_enrollment_verified_at !== null;
    }

    public function validFactorProof(Request $request, User $user): bool
    {
        $proof = $request->session()->get('portal.factor_proof');

        return $this->hasConfirmedFactor($user) && is_string($proof)
            && hash_equals($this->factorFingerprint($user), $proof);
    }

    public function requiresEnrolledPasskey(User $user): bool
    {
        return $user->passkey_factor_required === true
            || ($user->hasPasskeysEnabled() && ($this->mfaRequired($user) || blank($user->getAuthPassword())));
    }

    public function canConvertPasskeyPurpose(User $user): bool
    {
        return $user->passkey_factor_required === true
            && $user->hasPasskeysEnabled()
            && filled($user->getAuthPassword())
            && ! $this->hasConfirmedFactor($user)
            && blank($user->two_factor_enrollment_owner)
            && $user->two_factor_enrollment_verified_at === null
            && ! $this->mfaRequired($user)
            && app(PasskeyAvailability::class)->enabled();
    }

    public function canDisableTotp(User $user): bool
    {
        if (! $this->hasConfirmedFactor($user)) {
            return false;
        }

        $hasPasskeys = $user->hasPasskeysEnabled();

        return ($hasPasskeys && app(PasskeyAvailability::class)->enabled())
            || (! $hasPasskeys && $user->passkey_factor_required !== true && ! $this->mfaRequired($user) && filled($user->getAuthPassword()));
    }

    public function recordFactorProof(Request $request, User $user): void
    {
        $request->session()->put('portal.factor_proof', $this->factorFingerprint($user));
    }

    public function recordPasskeyProof(Request $request, Passkey $passkey): void
    {
        $request->session()->put('portal.passkey_proof', (string) $passkey->id);
    }

    public function validPasskeyProof(Request $request, User $user): bool
    {
        $id = $request->session()->get('portal.passkey_proof');

        return app(PasskeyAvailability::class)->enabled() && is_string($id)
            && $user->passkeys()->whereKey($id)->exists();
    }

    private function factorFingerprint(User $user): string
    {
        return hash_hmac('sha256', (string) $user->two_factor_secret, (string) config('app.key'));
    }

    public function credentialFingerprint(User $user): string
    {
        $credentials = $user->getKey().'|'.$user->email.'|'.$user->getAuthPassword();
        if ((int) $user->auth_security_version > 0) {
            $credentials .= '|security:'.(int) $user->auth_security_version;
        }

        return hash_hmac('sha256', $credentials, (string) config('app.key'));
    }

    public function recordCredentialProof(Request $request, User $user): void
    {
        $request->session()->put('portal.credential_proof', $this->credentialFingerprint($user));
    }

    public function recordCurrentCredentialProof(Request $request): void
    {
        if ($user = $this->user()) {
            $this->recordCredentialProof($request, $user);
        }
    }

    public function invalidateUnprovedFactorSession(Request $request): void
    {
        $user = $this->user();
        if (! $user) {
            return;
        }

        if (! $this->validCredentialSession($request, $user)) {
            // A changed credential or factor in another session must never
            // turn this older browser into an authenticated session.
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
    }

    public function validCredentialSession(Request $request, User $user): bool
    {
        $credential = $request->session()->get('portal.credential_proof');
        $proof = $request->session()->get('portal.factor_proof');

        return $user->isActive() && is_string($credential)
            && hash_equals($this->credentialFingerprint($user), $credential)
            && (! $request->session()->has('portal.passkey_proof') || $this->validPasskeyProof($request, $user))
            && (! $this->hasConfirmedFactor($user) || $this->validPasskeyProof($request, $user)
                || (is_string($proof) && hash_equals($this->factorFingerprint($user), $proof)));
    }

    public function beginChallenge(Request $request): void
    {
        $id = $request->session()->get('login.id');
        $user = CanonicalUserId::valid($id) ? User::find($id) : null;
        if (! $user) {
            $this->clearChallenge($request);

            return;
        }
        $request->session()->put('portal.challenge_at', now()->timestamp);
        $request->session()->put('portal.challenge_credential', $this->credentialFingerprint($user));
        $request->session()->regenerate();
    }

    public function challengedUser(Request $request): ?User
    {
        $id = $request->session()->get('login.id');
        $started = $request->session()->get('portal.challenge_at');
        if (! CanonicalUserId::valid($id)) {
            return null;
        }
        if (! is_int($started) || now()->timestamp - $started >= (int) config('portal.challenge_timeout')) {
            $this->clearChallenge($request);

            return null;
        }

        $user = User::find($id);
        if (! $user || ! $user->isActive() || ! $this->hasConfirmedFactor($user)
            || ! is_string($request->session()->get('portal.challenge_credential'))
            || ! hash_equals($this->credentialFingerprint($user), $request->session()->get('portal.challenge_credential'))) {
            $this->clearChallenge($request);

            return null;
        }

        return $user;
    }

    public function clearChallenge(Request $request): void
    {
        $request->session()->forget(['login.id', 'login.remember', 'portal.challenge_at', 'portal.challenge_credential']);
    }

    /** @return list<string> */
    public function grantedCapabilities(User $user): array
    {
        return $user->getAllPermissions()->pluck('name')->diff(PermissionCatalog::RETIRED_GLOBAL)->unique()->sort()->values()->all();
    }

    /**
     * The caller owns the transaction and acquires any preceding access lock.
     *
     * @param  list<string>  $expectedStates
     */
    public function lockAuthorizedUser(Request $request, User $user, array $expectedStates = ['authenticated', 'team_workspace']): User
    {
        $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
        $user->refresh();
        abort_unless(in_array($this->state($request), $expectedStates, true)
            && $this->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 403);

        return $locked;
    }

    public function state(Request $request): string
    {
        $this->invalidateUnprovedFactorSession($request);
        $user = $this->user();
        if (! $user) {
            return $this->challengedUser($request) ? 'two_factor_challenge' : 'guest';
        }

        return $this->stateForUser($request, $user);
    }

    public function stateForUser(Request $request, User $user): string
    {
        if (! $this->validCredentialSession($request, $user)) {
            return 'guest';
        }
        if (! $user->hasVerifiedEmail()) {
            return 'verification_required';
        }
        if (app(PasswordLifecycle::class)->reason($user) !== null) {
            return 'password_change_required';
        }
        $passkeyProof = $this->validPasskeyProof($request, $user);
        $requiresPasskey = $this->requiresEnrolledPasskey($user);
        if ($this->hasVerifiedTotpEnrollment($request, $user)
            && ! ($request->session()->get('portal.account_enrollment') === $user->getKey()
                && (! $this->mfaRequired($user) || $passkeyProof) && (! $requiresPasskey || $passkeyProof))) {
            return 'mfa_recovery_required';
        }
        if ($requiresPasskey && ! $this->hasConfirmedFactor($user) && ! $passkeyProof) {
            return 'passkey_challenge_required';
        }
        if ($this->mfaRequired($user) && ! $this->hasConfirmedFactor($user) && ! $passkeyProof) {
            return 'mfa_enrollment_required';
        }
        if ($this->hasConfirmedFactor($user) && $request->session()->get('portal.recovery_pending') === $user->getKey()
            && ! ($request->session()->get('portal.account_enrollment') === $user->getKey() && $passkeyProof)) {
            return 'mfa_recovery_required';
        }
        if (! in_array(self::ENTRY_PERMISSION, $this->grantedCapabilities($user), true)) {
            return app(TeamWorkspaceAccess::class)->hasEligibleWorkspace($user) ? 'team_workspace' : 'access_required';
        }

        return 'authenticated';
    }

    /** @return list<string> */
    public function capabilities(Request $request): array
    {
        $user = $this->user();

        return $user && $this->state($request) === 'authenticated' ? $this->grantedCapabilities($user) : [];
    }
}
