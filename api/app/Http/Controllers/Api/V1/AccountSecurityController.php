<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Account\CancelRecoveryCodeRotation;
use App\Actions\Account\ChangeAccountPassword;
use App\Actions\Account\DisableAccountTotp;
use App\Actions\Account\FinishRecoveryCodeRotation;
use App\Actions\Account\StageRecoveryCodeRotation;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Audit\AdministrationActivity;
use App\Services\Auth\DatabaseSessions;
use App\Services\Auth\PasswordRules;
use App\Services\Auth\PortalSession;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

final class AccountSecurityController
{
    public function __construct(private readonly PortalSession $portal, private readonly DatabaseSessions $sessions) {}

    public function regenerateRecoveryCodes(Request $request, StageRecoveryCodeRotation $rotation): JsonResponse
    {
        $user = $this->requireUser();
        $candidate = $rotation->execute($request, $user);

        return response()->json($candidate);
    }

    public function finishRecoveryCodeRotation(Request $request, FinishRecoveryCodeRotation $rotation): Response
    {
        $user = $this->requireUser();
        $id = $request->validate(['candidate_id' => ['required', 'uuid']])['candidate_id'];
        $rotation->execute($request, $user, $id);

        return response()->noContent();
    }

    public function cancelRecoveryCodeRotation(Request $request, CancelRecoveryCodeRotation $rotation): Response
    {
        $user = $this->requireUser();
        $id = $request->validate(['candidate_id' => ['required', 'uuid']])['candidate_id'];
        $rotation->execute($request, $user, $id);

        return response()->noContent();
    }

    public function disableTotp(Request $request, DisableAccountTotp $disable): Response
    {
        $user = $this->requireUser();
        $disable->execute($request, $user);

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
            $locked = $this->portal->lockAuthorizedUser($request, $user);
            $this->portal->requireActiveAuthenticator($request, $locked);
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

            app(AdministrationActivity::class)->account($locked, 'recovery_codes_viewed');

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

    public function changePassword(Request $request, ChangeAccountPassword $change): Response
    {
        return $this->changeLocalPassword($request, $change, ['authenticated', 'team_workspace']);
    }

    public function changeRequiredPassword(Request $request, ChangeAccountPassword $change): Response
    {
        return $this->changeLocalPassword($request, $change, ['password_change_required']);
    }

    /** @param list<string> $expectedStates */
    private function changeLocalPassword(Request $request, ChangeAccountPassword $change, array $expectedStates): Response
    {
        $user = $this->requireUser();
        abort_unless(in_array($this->portal->state($request), $expectedStates, true) && filled($user->getAuthPassword()), 403);
        $validated = $request->validate([
            'current_password' => ['required', 'string', 'current_password:web'],
            'password' => [...PasswordRules::newPassword(), 'different:current_password'],
        ]);
        $change->execute($request, $user, $expectedStates, $validated['current_password'], $validated['password']);

        return response()->noContent();
    }

    private function requireUser(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }
}
