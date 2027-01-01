<?php

namespace App\Services\Access;

use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Audit\AdministrationActivity;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PortalSession;
use App\Services\Auth\RecoveryCodeRotation;
use App\Services\Notifications\AccountNoticeRecorder;
use App\Services\Realtime\AuthorizationInvalidation;
use App\Services\Teams\TeamMembershipService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\DisableTwoFactorAuthentication;
use Laravel\Passkeys\Actions\DeletePasskey;

final class UserAdministrationMutation
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly UserAdministrationAccess $access,
        private readonly DatabaseSessions $sessions,
    ) {}

    /** @param array{version:int,active:bool,reason:string} $validated */
    public function updateStatus(Request $request, User $actor, string $id, array $validated): void
    {
        $reason = $this->reason($validated['reason']);
        DB::transaction(function () use ($request, $actor, $id, $validated, $reason): void {
            [$lockedActor, $target] = $this->lockAuthorizedMutation($request, $actor, $id, $validated['version'], 'users.manage');
            if ($target->isActive() === $validated['active']) {
                return;
            }
            $before = AppAdminInvariant::before();
            if (! $validated['active']) {
                app(TeamMembershipService::class)->assertCanDeactivateUserLocked($target);
                $this->revokeSessionsLocked($target);
            }
            $target->forceFill(['deactivated_at' => $validated['active'] ? null : now()])->save();
            AppAdminInvariant::assertPreserved($before);
            $this->bumpRevisionLocked($target);
            $this->record($lockedActor, $target, $validated['active'] ? 'account_activated' : 'account_deactivated', $reason);
        });
        $request->session()->forget('auth.password_confirmed_at');
    }

    /** @param array{version:int,reason:string} $validated */
    public function revokeSessions(Request $request, User $actor, string $id, array $validated): void
    {
        $reason = $this->reason($validated['reason']);
        DB::transaction(function () use ($request, $actor, $id, $validated, $reason): void {
            [$lockedActor, $target] = $this->lockAuthorizedMutation($request, $actor, $id, $validated['version'], 'users.manage');
            $this->revokeSessionsLocked($target);
            $this->bumpRevisionLocked($target);
            $this->record($lockedActor, $target, 'account_sessions_revoked', $reason);
        });
        $request->session()->forget('auth.password_confirmed_at');
    }

    /** @param array{version:int,reason:string,current_password:string} $validated */
    public function resetAuthenticator(Request $request, User $actor, string $id, array $validated): void
    {
        $this->recoverSecurity($request, $actor, $id, $validated, 'authenticator');
    }

    /** @param array{version:int,reason:string,current_password:string} $validated */
    public function removePasskeys(Request $request, User $actor, string $id, array $validated): void
    {
        $this->recoverSecurity($request, $actor, $id, $validated, 'passkeys');
    }

    /** @param array{version:int,reason:string,current_password:string} $validated */
    private function recoverSecurity(Request $request, User $actor, string $id, array $validated, string $factor): void
    {
        $reason = $this->reason($validated['reason']);
        DB::transaction(function () use ($request, $actor, $id, $validated, $reason, $factor): void {
            [$lockedActor, $target] = $this->lockAuthorizedMutation($request, $actor, $id, $validated['version'], 'users.security.recover', $validated['current_password']);
            abort_if(isset($this->access->protectedAccounts([$target->getKey()])[(string) $target->getKey()]), 403, 'Protected accounts cannot be recovered by an administrator.');
            abort_unless($target->isActive() && $target->hasVerifiedEmail(), 409, 'The target must be an active verified account.');
            $eligible = $this->access->securityEligibility($target);
            $allowed = $factor === 'authenticator' ? $eligible['can_reset_totp'] : $eligible['can_remove_passkeys'];
            abort_unless($allowed, 409, 'Keep a usable independent enrolled authentication factor. Use verified identity recovery if the last factor is unavailable.');
            // Retain strong authentication; an administrative operation must not turn an MFA account into a password-only account.
            $this->revokeSessionsLocked($target);
            if ($factor === 'authenticator') {
                $target->forceFill(['passkey_factor_required' => true])->save();
                app(DisableTwoFactorAuthentication::class)($target);
                $target->forceFill(['two_factor_recovery_code_total' => null, 'two_factor_enrollment_owner' => null, 'two_factor_enrollment_verified_at' => null])->save();
            } else {
                $delete = app(DeletePasskey::class);
                foreach ($target->passkeys()->lockForUpdate()->get() as $passkey) {
                    $delete($target, $passkey);
                }
                $target->forceFill(['passkey_factor_required' => false])->save();
            }
            $this->bumpRevisionLocked($target);
            $this->record($lockedActor, $target, $factor === 'authenticator' ? 'account_authenticator_reset' : 'account_passkeys_removed', $reason);
            app(AccountNoticeRecorder::class)->record($target, $factor === 'authenticator' ? AccountNoticeType::AuthenticatorResetByAdmin : AccountNoticeType::PasskeysRemovedByAdmin);
        });
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_confirmed_at']);
    }

    private function reason(string $reason): string
    {
        $reason = trim($reason);
        if ($reason === '') {
            throw ValidationException::withMessages(['reason' => ['Explain the account administration action.']]);
        }

        return $reason;
    }

    /** @return array{User,User} */
    public function lockAuthorizedMutation(Request $request, User $actor, string $id, int $version, string $permission, ?string $password = null): array
    {
        AccessMutationLock::acquire();
        $lockedActor = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
        $actor->refresh();
        $actor->unsetRelations();
        $this->access->actor($request, $permission);
        abort_unless($lockedActor->isActive() && hash_equals($this->portal->credentialFingerprint($lockedActor), (string) $request->session()->get('portal.credential_proof')), 403);
        if ($password !== null) {
            abort_unless(filled($lockedActor->getAuthPassword()), 403, 'Password confirmation is unavailable.');
            if (! Hash::check($password, $lockedActor->getAuthPassword())) {
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }
        } else {
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
        }
        $target = User::query()->whereKey($id)->lockForUpdate()->firstOrFail();
        abort_if($lockedActor->is($target), 403, 'Manage your own account from My account.');
        abort_unless((int) $target->access_revision === $version, 409, 'The account changed. Reload its current access.');

        $this->assertAccountAuthority($lockedActor, $target);

        return [$lockedActor, $target];
    }

    private function assertAccountAuthority(User $actor, User $target): void
    {
        $target->unsetRelations();
        $actor->unsetRelations();
        abort_unless($this->access->hasAccountAuthority($actor, $target), 403, 'This account is outside your administrative authority.');
    }

    private function revokeSessionsLocked(User $target): void
    {
        $this->sessions->revoke($target);
        app(RecoveryCodeRotation::class)->forgetUser($target);
        $target->forceFill(['remember_token' => Str::random(60)])->save();
        // This also invalidates a concurrent session request with an older credential proof.
        $target->increment('auth_security_version');
    }

    public function bumpRevisionLocked(User $target): void
    {
        abort_if((int) $target->access_revision >= 9007199254740990, 503);
        $target->increment('access_revision');
        app(AuthorizationInvalidation::class)->accounts([(string) $target->getKey()]);
    }

    private function record(User $actor, User $target, string $event, string $reason): void
    {
        app(AdministrationActivity::class)->user($actor, $target, $event, $reason);
    }
}
