<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Notifications\AccountNoticeRecorder;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Events\TwoFactorAuthenticationConfirmed;
use Laravel\Fortify\Fortify;

final class TotpEnrollmentController
{
    public function __construct(private readonly PortalSession $portal) {}

    public function enable(Request $request, EnableTwoFactorAuthentication $enable): JsonResponse
    {
        return $this->locked($request, function (User $user) use ($request, $enable): JsonResponse {
            abort_if($this->portal->hasConfirmedFactor($user), 403, 'An authenticator is already active.');
            $state = $this->portal->state($request);
            abort_if($this->portal->hasVerifiedTotpEnrollment($request, $user), 409, 'Finish or cancel the current enrollment.');
            abort_unless(in_array($state, ['authenticated', 'team_workspace', 'mfa_enrollment_required', 'access_required'], true), 403, 'Complete the required authentication step first.');

            if (! $this->portal->ownsTotpEnrollment($request, $user)) {
                // Fresh proof on a new session starts a new draft, never rotates
                // an active factor. The old draft token cannot mutate the new one.
                $token = Str::random(64);
                $enable($user, filled($user->two_factor_secret));
                $user->forceFill([
                    'two_factor_enrollment_owner' => hash('sha256', $token),
                    'two_factor_enrollment_verified_at' => null,
                ])->save();
                $request->session()->put('portal.enrollment_token', $token);
                $request->session()->forget(['portal.recovery_pending', 'portal.recovery_issued', 'portal.account_enrollment']);
            }
            $user->recordRecoveryCodeSet();
            $request->session()->put('portal.enrollment_user', $user->getKey());
            if (in_array($state, ['authenticated', 'team_workspace'], true)) {
                $request->session()->put('portal.account_enrollment', $user->getKey());
            }

            return response()->json([]);
        });
    }

    public function qr(Request $request): JsonResponse
    {
        return $this->locked($request, function (User $user) use ($request): JsonResponse {
            $this->requireDraft($request, $user);

            return response()->json(['svg' => $user->twoFactorQrCodeSvg(), 'url' => $user->twoFactorQrCodeUrl()]);
        });
    }

    public function secret(Request $request): JsonResponse
    {
        return $this->locked($request, function (User $user) use ($request): JsonResponse {
            $this->requireDraft($request, $user);

            return response()->json(['secretKey' => Fortify::currentEncrypter()->decrypt($user->two_factor_secret)]);
        });
    }

    public function verify(Request $request, TwoFactorAuthenticationProvider $provider): JsonResponse
    {
        $validated = $request->validate(['code' => ['required', 'string', 'regex:/^\d{6}$/D']]);

        return $this->locked($request, function (User $user) use ($request, $provider, $validated): JsonResponse {
            $this->requireDraft($request, $user);
            if (! $provider->verify(Fortify::currentEncrypter()->decrypt($user->two_factor_secret), $validated['code'])) {
                throw ValidationException::withMessages(['code' => [__('The provided two factor authentication code was invalid.')]]);
            }
            // Only activation publishes confirmed_at, so no other browser can
            // claim this verified but unacknowledged draft as an active factor.
            $user->forceFill(['two_factor_enrollment_verified_at' => now()])->save();
            $request->session()->put('portal.recovery_pending', $user->getKey());
            $request->session()->forget('portal.recovery_issued');

            return response()->json([]);
        });
    }

    public function recovery(Request $request): JsonResponse
    {
        return $this->locked($request, function (User $user) use ($request): JsonResponse {
            abort_unless($this->recoverable($request, $user), 403, 'No recovery-code enrollment in this session.');
            $request->session()->put('portal.recovery_issued', $user->getKey());

            return response()->json($user->recoveryCodes());
        });
    }

    public function activate(Request $request): Response
    {
        $this->locked($request, function (User $user) use ($request): void {
            abort_unless($this->recoverable($request, $user), 403, 'No recovery-code enrollment in this session.');
            abort_unless($request->session()->get('portal.recovery_issued') === $user->getKey(), 409, 'Retrieve recovery codes first.');
            if ($this->portal->hasVerifiedTotpEnrollment($request, $user)) {
                $user->forceFill([
                    'two_factor_confirmed_at' => now(),
                    'two_factor_enrollment_owner' => null,
                    'two_factor_enrollment_verified_at' => null,
                ])->save();
                $this->portal->recordFactorProof($request, $user);
                app(AccountNoticeRecorder::class)->record($user, AccountNoticeType::AuthenticatorActivated);
                TwoFactorAuthenticationConfirmed::dispatch($user);
            }
        });
        $this->clearEnrollmentSession($request);

        return response()->noContent();
    }

    public function cancel(Request $request): Response
    {
        $this->locked($request, function (User $user) use ($request): void {
            // An already active factor, including legacy confirmed enrollment,
            // cannot be rolled back from setup.
            abort_unless($this->portal->ownsTotpEnrollment($request, $user), 409, 'No cancellable enrollment in this session.');
            $user->forceFill([
                'two_factor_secret' => null,
                'two_factor_recovery_codes' => null,
                'two_factor_recovery_code_total' => null,
                'two_factor_confirmed_at' => null,
                'two_factor_enrollment_owner' => null,
                'two_factor_enrollment_verified_at' => null,
            ])->save();
        });
        $request->session()->forget('portal.factor_proof');
        $this->clearEnrollmentSession($request);

        return response()->noContent();
    }

    private function clearEnrollmentSession(Request $request): void
    {
        $request->session()->forget(['portal.recovery_pending', 'portal.recovery_issued', 'portal.enrollment_user', 'portal.enrollment_token', 'portal.account_enrollment', 'auth.password_confirmed_at']);
        $request->session()->regenerate(true);
    }

    private function requireDraft(Request $request, User $user): void
    {
        abort_if($this->portal->hasConfirmedFactor($user), 403);
        abort_unless(filled($user->two_factor_secret), 409, 'Start enrollment first.');
        abort_unless($this->portal->ownsTotpEnrollment($request, $user), 403);
        abort_if($user->two_factor_enrollment_verified_at !== null, 403, 'Finish or cancel the current enrollment.');
    }

    private function recoverable(Request $request, User $user): bool
    {
        if ($this->portal->hasVerifiedTotpEnrollment($request, $user)) {
            return true;
        }

        // Compatibility for already-confirmed enrollment before the migration.
        // Such a factor is active and cannot be cancelled by this endpoint.
        return $this->portal->validFactorProof($request, $user)
            && $request->session()->get('portal.enrollment_user') === $user->getKey()
            && $request->session()->get('portal.recovery_pending') === $user->getKey();
    }

    /**
     * @template T
     *
     * @param  Closure(User): T  $action
     * @return T
     */
    private function locked(Request $request, Closure $action): mixed
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);
        abort_unless($user->hasVerifiedEmail(), 403);

        return DB::transaction(function () use ($request, $user, $action): mixed {
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($locked->hasVerifiedEmail() && $this->portal->credentialFingerprint($locked) === $request->session()->get('portal.credential_proof'), 403);
            $user->refresh();
            abort_if(in_array($this->portal->state($request), ['guest', 'password_change_required'], true), 403);
            $result = $action($locked);
            $user->refresh();

            return $result;
        });
    }
}
