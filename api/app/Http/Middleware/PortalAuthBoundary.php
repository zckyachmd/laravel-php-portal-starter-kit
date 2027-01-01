<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\InvitationService;
use App\Services\Access\RegistrationDefaultAccess;
use App\Services\Auth\PasswordRules;
use App\Services\Auth\PortalSession;
use App\Services\Settings\AccessSettings;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

final class PortalAuthBoundary
{
    public function __construct(private readonly PortalSession $portal) {}

    public function handle(Request $request, Closure $next, string $stage = 'json'): Response
    {
        if ($stage !== 'verify') {
            $request->headers->set('Accept', 'application/json');
        }

        $this->portal->invalidateUnprovedFactorSession($request);

        if ($stage === 'login') {
            abort_if($this->portal->user() !== null, 409, 'Already signed in.');
            // A new attempt cannot inherit a different account's pending challenge or proof.
            $this->portal->clearChallenge($request);
            $request->session()->forget(['auth.password_confirmed_at', 'portal.enrollment_user', 'portal.enrollment_token', 'portal.recovery_pending', 'portal.recovery_issued', 'portal.factor_proof', 'portal.credential_proof', 'portal.passkey_proof', 'portal.account_enrollment', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);
            $request->merge(['remember' => false]);
            $response = $next($request);
            if ($request->session()->has('login.id')) {
                $this->portal->beginChallenge($request);
            } elseif ($authenticated = $this->portal->user()) {
                $this->recordSignIn($request, $authenticated);
                $this->portal->recordCredentialProof($request, $authenticated);
            }

            return $response;
        }

        if ($stage === 'invitation-register') {
            abort_if($this->portal->user() !== null || $this->portal->challengedUser($request) !== null, 409, 'Finish or cancel the current sign-in first.');
            if (array_diff(array_keys($request->all()), ['name', 'email', 'password', 'password_confirmation']) !== []) {
                throw ValidationException::withMessages(['invitation' => ['Unexpected registration fields.']]);
            }
            $validated = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);
            $request->merge(['email' => Str::lower($validated['email']), 'remember' => false]);

            return app(InvitationService::class)->register($request, $next);
        }

        if (in_array($stage, ['register', 'forgot', 'reset'], true)) {
            $policy = app(AccessSettings::class)->current();
            if ($stage === 'register') {
                abort_unless($policy['registration_enabled'], 403, 'Registration is disabled.');
            } elseif ($stage === 'forgot') {
                abort_unless($policy['forgot_password_enabled'] && $policy['reset_email_enabled'], 403, 'Password recovery is unavailable.');
            } else {
                abort_unless($policy['reset_email_enabled'], 403, 'Password recovery is unavailable.');
            }
            abort_if($this->portal->user() !== null || $this->portal->challengedUser($request) !== null, 409, 'Finish or cancel the current sign-in first.');
            $validated = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);
            $request->merge(['email' => Str::lower($validated['email']), 'remember' => false]);

            if ($stage === 'register') {
                return DB::transaction(function () use ($request, $next): Response {
                    AccessMutationLock::acquire();
                    $policy = app(AccessSettings::class)->current(lock: true);
                    abort_unless($policy['registration_enabled'], 403, 'Registration is disabled.');
                    $preparedInvitation = app(InvitationService::class)->hasPreparedIntent($request);
                    $response = $next($request);
                    $this->portal->recordCurrentCredentialProof($request);
                    if (! $preparedInvitation && $response->isSuccessful() && ($user = $this->portal->user())) {
                        app(RegistrationDefaultAccess::class)->stamp($user, $policy['version']);
                    }

                    return $response;
                });
            }
            if ($stage === 'reset') {
                $request->validate([
                    'token' => ['required', 'string', 'max:255'],
                    'password' => PasswordRules::newPassword(),
                ]);

                return DB::transaction(function () use ($request, $next): Response {
                    // Hold the account lock until the broker deletes its one-use token.
                    $user = User::query()->where('email', $request->input('email'))->lockForUpdate()->first();
                    $policy = app(AccessSettings::class)->current(lock: true);
                    abort_unless($policy['reset_email_enabled'], 403, 'Password recovery is unavailable.');
                    if (! $user || ! filled($user->getAuthPassword())) {
                        throw ValidationException::withMessages(['token' => ['The password reset link is invalid or expired.']]);
                    }

                    return $next($request);
                });
            }
        }

        if ($stage === 'challenge') {
            abort_if($this->portal->user() !== null, 409, 'Already signed in.');
            $user = $this->portal->challengedUser($request);
            abort_unless($user !== null, 401, 'The sign-in challenge has expired.');
            $request->validate([
                'code' => ['required_without:recovery_code', 'prohibits:recovery_code', 'nullable', 'string', 'regex:/^\d{6}$/D'],
                'recovery_code' => ['required_without:code', 'prohibits:code', 'nullable', 'string', 'max:128'],
            ]);

            // Serialize factor use for this account to prevent concurrent recovery-code reuse.
            return DB::transaction(function () use ($user, $request, $next): Response {
                $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->first();
                abort_unless($locked && $locked->isActive() && $this->portal->hasConfirmedFactor($locked)
                    && $request->session()->get('portal.challenge_credential') === $this->portal->credentialFingerprint($locked), 401);
                $response = $next($request);
                if ($response->isSuccessful() && ($authenticated = $this->portal->user())) {
                    $this->recordSignIn($request, $authenticated);
                    $this->portal->recordCredentialProof($request, $authenticated);
                    $this->portal->recordFactorProof($request, $authenticated);
                    $this->portal->clearChallenge($request);

                    if ($request->filled('recovery_code')) {
                        return response()->json($authenticated->recoveryCodeCounts());
                    }
                }

                return $response;
            });
        }

        if ($stage === 'password') {
            $user = $this->portal->user();
            abort_unless($user !== null, 401);
            abort_unless($user->hasVerifiedEmail() && $this->portal->state($request) !== 'password_change_required', 403);
            $request->validate(['password' => ['required', 'string']]);
        }

        return $next($request);
    }

    private function recordSignIn(Request $request, User $user): void
    {
        if (! $user->recordSignIn()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
            abort(403, 'Unable to sign in with this account.');
        }
    }
}
