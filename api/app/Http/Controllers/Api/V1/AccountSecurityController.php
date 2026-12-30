<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\DatabaseSessions;
use App\Auth\PasskeyCeremony;
use App\Auth\PasswordLifecycle;
use App\Auth\PasswordRules;
use App\Auth\PortalSession;
use App\Auth\RecoveryCodeRotation;
use App\Inbox\AccountInbox;
use App\Inbox\AccountNoticeType;
use App\Models\User;
use App\Services\Account\PendingEmailChange;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\DisableTwoFactorAuthentication;
use Laravel\Fortify\Events\PasswordUpdatedViaController;
use Laravel\Fortify\Events\RecoveryCodesGenerated;

final class AccountSecurityController
{
    public function __construct(private readonly PortalSession $portal, private readonly DatabaseSessions $sessions) {}

    public function regenerateRecoveryCodes(Request $request, RecoveryCodeRotation $rotation): JsonResponse
    {
        $user = $this->requireUser();
        $candidate = DB::transaction(function () use ($request, $user, $rotation): array {
            AccessMutationLock::acquire();
            $locked = $this->lockAuthorizedUser($request, $user);
            $this->requireActiveAuthenticator($request, $locked);

            return $rotation->stage($request, $locked);
        });
        // The short-lived, session-bound candidate is the scoped continuation
        // of this proof. It cannot authorize any other sensitive operation.
        $request->session()->forget('auth.password_confirmed_at');

        return response()->json($candidate);
    }

    public function finishRecoveryCodeRotation(Request $request, RecoveryCodeRotation $rotation): Response
    {
        $user = $this->requireUser();
        $id = $request->validate(['candidate_id' => ['required', 'uuid']])['candidate_id'];
        DB::transaction(function () use ($request, $user, $rotation, $id): void {
            AccessMutationLock::acquire();
            $locked = $this->lockAuthorizedUser($request, $user);
            $this->requireActiveAuthenticator($request, $locked);
            $rotation->finish($request, $locked, $id);
            app(AccountInbox::class)->record($locked, AccountNoticeType::RecoveryCodesReplaced);
            $user->refresh();
        });
        RecoveryCodesGenerated::dispatch($user);
        $request->session()->forget('auth.password_confirmed_at');
        $request->session()->regenerate(true);

        return response()->noContent();
    }

    public function cancelRecoveryCodeRotation(Request $request, RecoveryCodeRotation $rotation): Response
    {
        $user = $this->requireUser();
        $id = $request->validate(['candidate_id' => ['required', 'uuid']])['candidate_id'];
        DB::transaction(function () use ($request, $user, $rotation, $id): void {
            AccessMutationLock::acquire();
            $locked = $this->lockAuthorizedUser($request, $user);
            $rotation->cancel($request, $locked, $id);
        });

        return response()->noContent();
    }

    private function requireActiveAuthenticator(Request $request, User $user): void
    {
        abort_unless($this->portal->hasConfirmedFactor($user), 409, 'No confirmed authenticator is enrolled.');
        abort_if($request->session()->has('portal.recovery_pending'), 409, 'Complete current recovery-code setup first.');
    }

    public function disableTotp(Request $request, DisableTwoFactorAuthentication $disable, PasskeyCeremony $ceremony): Response
    {
        $user = $this->requireUser();
        DB::transaction(function () use ($request, $user, $disable, $ceremony): void {
            AccessMutationLock::acquire();
            $locked = $this->lockAuthorizedUser($request, $user);
            abort_unless($this->portal->hasConfirmedFactor($locked), 409, 'No confirmed authenticator is enrolled.');
            abort_if($request->session()->has('portal.recovery_pending'), 409, 'Complete current recovery-code setup first.');
            abort_unless($this->portal->canDisableTotp($locked), 409, 'Keep at least one eligible authentication factor.');
            if ($locked->hasPasskeysEnabled()) {
                $ceremony->configure();
                // Preserve the explicitly retained factor when removing the authenticator.
                $locked->forceFill(['passkey_factor_required' => true])->save();
            }
            $this->sessions->revoke($locked, $request->session()->getId());
            $disable($locked);
            app(RecoveryCodeRotation::class)->forgetUser($locked);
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

    public function viewRecoveryCodes(Request $request): JsonResponse
    {
        $user = $this->requireUser();
        // Only an explicit JSON body carries this operation's independent proof.
        abort_unless($request->isJson() && $request->query->count() === 0, 422);
        abort_unless(array_keys($request->json()->all()) === ['current_password'], 422);
        $validated = $request->validate([
            'current_password' => ['required', 'string', 'regex:/\\A[^\\x00]{1,72}\\z/'],
        ]);
        $codes = DB::transaction(function () use ($request, $user, $validated): array {
            AccessMutationLock::acquire();
            $locked = $this->lockAuthorizedUser($request, $user);
            $this->requireActiveAuthenticator($request, $locked);
            abort_unless(filled($locked->getAuthPassword()), 403, 'Password confirmation is unavailable.');
            abort_if(filled($locked->two_factor_enrollment_owner) || $locked->two_factor_enrollment_verified_at !== null
                || DB::table('pending_recovery_rotations')->where('user_id', $locked->getKey())->where('expires_at', '>', now())->exists(),
                409, 'Complete or cancel the pending recovery-code operation first.');
            if (config('session.driver') === 'database') {
                abort_unless($this->sessions->activeFor($locked)->where('id', $request->session()->getId())->exists(), 403);
            } else {
                abort_unless(app()->environment('testing'), 503, 'Account session management is unavailable.');
            }
            if (! Hash::check($validated['current_password'], $locked->getAuthPassword())) {
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }

            try {
                $remaining = $locked->recoveryCodes();
            } catch (DecryptException|\JsonException) {
                abort(409, 'Recovery codes are unavailable.');
            }
            $remaining = $this->validatedRecoveryCodes($remaining);

            DB::table('account_security_event_audit')->insert([
                'id' => (string) Str::uuid7(),
                'actor_user_id' => $locked->getKey(),
                'event' => 'recovery_codes_viewed',
                'created_at' => now(),
            ]);

            return $remaining;
        });

        // Do not create or consume a general-purpose session confirmation here.
        return response()->json(['codes' => $codes])->header('Cache-Control', 'no-store, private');
    }

    /** @return list<string> */
    private function validatedRecoveryCodes(mixed $decoded): array
    {
        // Stored legacy JSON can be invalid despite Fortify's array PHPDoc.
        abort_unless(is_array($decoded) && array_is_list($decoded) && count($decoded) <= 20, 409, 'Recovery codes are unavailable.');
        $codes = [];
        foreach ($decoded as $code) {
            abort_unless(is_string($code) && $code !== '' && strlen($code) <= 128 && ! in_array($code, $codes, true), 409, 'Recovery codes are unavailable.');
            $codes[] = $code;
        }

        return $codes;
    }

    public function changePassword(Request $request): Response
    {
        return $this->changeLocalPassword($request, ['authenticated', 'team_workspace']);
    }

    public function changeRequiredPassword(Request $request): Response
    {
        return $this->changeLocalPassword($request, ['password_change_required']);
    }

    /** @param list<string> $expectedStates */
    private function changeLocalPassword(Request $request, array $expectedStates): Response
    {
        $user = $this->requireUser();
        abort_unless(in_array($this->portal->state($request), $expectedStates, true) && filled($user->getAuthPassword()), 403);
        $validated = $request->validate([
            'current_password' => ['required', 'string', 'current_password:web'],
            'password' => [...PasswordRules::newPassword(), 'different:current_password'],
        ]);
        DB::transaction(function () use ($request, $user, $validated, $expectedStates): void {
            AccessMutationLock::acquire();
            $locked = $this->lockAuthorizedUser($request, $user, $expectedStates);
            app(RuntimeSettings::class)->revision('authentication', true);
            $request->validate(['password' => PasswordRules::newPassword()]);
            if (! Hash::check($validated['current_password'], $locked->getAuthPassword())) {
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }
            $this->sessions->revoke($locked, $request->session()->getId());
            $broker = Password::broker();
            abort_unless($broker instanceof PasswordBroker, 503, 'Password recovery service is unavailable.');
            $broker->deleteToken($locked);
            app(RecoveryCodeRotation::class)->forgetUser($locked);
            $locked->forceFill(['password' => $validated['password'], 'remember_token' => Str::random(60), ...PendingEmailChange::clearFields(), ...PasswordLifecycle::changedFields()])->save();
            app(AccountInbox::class)->record($locked, AccountNoticeType::PasswordChanged);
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

    /** @param list<string> $expectedStates */
    private function lockAuthorizedUser(Request $request, User $user, array $expectedStates = ['authenticated', 'team_workspace']): User
    {
        $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
        $user->refresh();
        abort_unless(in_array($this->portal->state($request), $expectedStates, true)
            && $this->portal->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 403);

        return $locked;
    }
}
