<?php

namespace App\Http\Middleware;

use App\Auth\PasswordRules;
use App\Auth\PortalSession;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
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
            $request->session()->forget(['auth.password_confirmed_at', 'portal.enrollment_user', 'portal.recovery_pending', 'portal.recovery_issued', 'portal.factor_proof', 'portal.credential_proof', 'portal.passkey_proof', 'portal.account_enrollment', 'portal.passkey_ceremony', 'passkey.verification_options', 'passkey.registration_options']);
            $request->merge(['remember' => false]);
            $response = $next($request);
            if ($request->session()->has('login.id')) {
                $this->portal->beginChallenge($request);
            } elseif ($authenticated = $this->portal->user()) {
                $this->portal->recordCredentialProof($request, $authenticated);
            }

            return $response;
        }

        if (in_array($stage, ['register', 'forgot', 'reset'], true)) {
            if ($stage === 'register') {
                abort_unless(config('portal.registration_enabled') === true, 403, 'Registration is disabled.');
            }
            abort_if($this->portal->user() !== null || $this->portal->challengedUser($request) !== null, 409, 'Finish or cancel the current sign-in first.');
            $validated = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);
            $request->merge(['email' => Str::lower($validated['email']), 'remember' => false]);

            if ($stage === 'register') {
                $response = $next($request);
                $this->portal->recordCurrentCredentialProof($request);

                return $response;
            }
            if ($stage === 'reset') {
                $request->validate([
                    'token' => ['required', 'string', 'max:255'],
                    'password' => PasswordRules::newPassword(),
                ]);

                return DB::transaction(function () use ($request, $next): Response {
                    // Hold the account lock until the broker deletes its one-use token.
                    User::query()->where('email', $request->input('email'))->lockForUpdate()->first();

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
                abort_unless($locked && $this->portal->hasConfirmedFactor($locked)
                    && $request->session()->get('portal.challenge_credential') === $this->portal->credentialFingerprint($locked), 401);
                $response = $next($request);
                if ($authenticated = $this->portal->user()) {
                    $this->portal->recordCredentialProof($request, $authenticated);
                    $this->portal->recordFactorProof($request, $authenticated);
                    $this->portal->clearChallenge($request);
                }

                return $response;
            });
        }

        if (in_array($stage, ['password', 'enable', 'secret', 'confirm', 'recovery', 'acknowledge'], true)) {
            $user = $this->portal->user();
            abort_unless($user !== null, 401);
            abort_unless($user->hasVerifiedEmail(), 403);

            if ($stage !== 'password') {
                if (in_array($stage, ['recovery', 'acknowledge'], true)) {
                    abort_unless($this->portal->hasConfirmedFactor($user)
                        && $request->session()->get('portal.enrollment_user') === $user->getKey()
                        && $request->session()->get('portal.recovery_pending') === $user->getKey(), 403);
                    if ($stage === 'acknowledge') {
                        abort_unless($request->session()->get('portal.recovery_issued') === $user->getKey(), 409, 'Retrieve recovery codes first.');
                    }
                } else {
                    abort_if($this->portal->state($request) === 'passkey_challenge_required', 403, 'Confirm your enrolled passkey first.');
                    abort_if($this->portal->hasConfirmedFactor($user), 403, 'A factor is already enrolled.');
                    if ($stage !== 'enable') {
                        abort_unless(filled($user->two_factor_secret), 409, 'Start enrollment first.');
                        abort_unless($request->session()->get('portal.enrollment_user') === $user->getKey(), 403);
                    }
                }
            }

            if ($stage === 'password') {
                $request->validate(['password' => ['required', 'string']]);
            }
            if ($stage === 'enable') {
                // Fortify's optional force flag must never rotate an existing factor here.
                $request->merge(['force' => false]);
            }
            if ($stage === 'confirm') {
                $request->validate(['code' => ['required', 'string', 'regex:/^\d{6}$/D']]);
            }

            if (in_array($stage, ['enable', 'confirm'], true)) {
                return DB::transaction(function () use ($user, $request, $next, $stage): Response {
                    $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->first();
                    abort_unless($locked && ! $this->portal->hasConfirmedFactor($locked), 403);
                    // Reload authoritative attributes after locking.
                    $user->refresh();
                    abort_if($this->portal->state($request) === 'passkey_challenge_required', 403, 'Confirm your enrolled passkey first.');
                    $accountEnrollment = $this->portal->state($request) === 'authenticated' && $this->portal->validPasskeyProof($request, $user);
                    $response = $next($request);
                    if ($response->isSuccessful()) {
                        if ($stage === 'enable') {
                            if ($accountEnrollment) {
                                $request->session()->put('portal.account_enrollment', $user->getKey());
                            }
                            $request->session()->put('portal.enrollment_user', $user->getKey());
                        } else {
                            $this->portal->recordFactorProof($request, $user->refresh());
                            $request->session()->put('portal.recovery_pending', $user->getKey());
                        }
                    }

                    return $response;
                });
            }
        }

        $response = $next($request);
        if ($stage === 'recovery' && $response->isSuccessful()) {
            $request->session()->put('portal.recovery_issued', $this->portal->user()?->getKey());
        }

        return $response;
    }
}
