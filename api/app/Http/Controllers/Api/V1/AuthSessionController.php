<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PortalSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class AuthSessionController
{
    public function options(): JsonResponse
    {
        return response()->json([
            'registration_enabled' => config('portal.registration_enabled') === true,
            'passkeys_enabled' => config('portal.passkeys_enabled') === true,
        ]);
    }

    public function session(Request $request, PortalSession $portal): JsonResponse
    {
        $state = $portal->state($request);
        $user = $portal->user();

        return response()->json([
            'state' => $state,
            'user' => $user ? [
                'id' => (string) $user->getKey(),
                'name' => $user->name,
                'username' => $user->username,
                'email' => $user->email,
                'email_verified' => $user->hasVerifiedEmail(),
            ] : null,
            'capabilities' => $portal->capabilities($request),
            'mfa_required' => $portal->mfaRequired(),
        ]);
    }

    public function access(Request $request, PortalSession $portal): JsonResponse
    {
        $state = $portal->state($request);
        abort_unless($portal->user() !== null, 401);
        abort_unless($state === 'authenticated', 403);

        return response()->json(['capabilities' => $portal->capabilities($request)]);
    }

    public function acknowledgeRecovery(Request $request): Response
    {
        $request->session()->forget(['portal.recovery_pending', 'portal.recovery_issued', 'portal.enrollment_user', 'portal.account_enrollment', 'auth.password_confirmed_at']);

        return response()->noContent();
    }

    public function cancelChallenge(Request $request, PortalSession $portal): Response
    {
        abort_if($portal->user() !== null, 409, 'Already signed in.');
        $portal->clearChallenge($request);
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
