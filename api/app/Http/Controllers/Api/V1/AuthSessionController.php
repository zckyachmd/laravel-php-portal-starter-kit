<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\InvitationService;
use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Services\Auth\SessionDescriptor;
use App\Services\Settings\PasskeyPolicy;
use App\Services\Settings\PasswordPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AuthenticationSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class AuthSessionController
{
    public function options(): JsonResponse
    {
        $policy = app(AccessSettings::class)->current();

        return response()->json([
            'registration_enabled' => $policy['registration_enabled'],
            'forgot_password_enabled' => $policy['forgot_password_enabled'],
            'reset_email_enabled' => $policy['reset_email_enabled'],
            'invitation_enabled' => $policy['invitation_enabled'],
            'invitation_available' => app(InvitationService::class)->available(),
            'password_policy' => app(PasswordPolicy::class)->presentation(),
            'allow_username_sign_in' => app(RuntimeSettings::class)->read(AuthenticationSettings::class)->allow_username_sign_in,
            'passkeys_enabled' => app(PasskeyPolicy::class)->available(),
        ]);
    }

    public function session(Request $request, PortalSession $portal): JsonResponse
    {
        return response()->json(app(SessionDescriptor::class)->describe($request, $portal));
    }

    public function access(Request $request, PortalSession $portal): JsonResponse
    {
        $state = $portal->state($request);
        abort_unless($portal->user() !== null, 401);
        abort_unless($state === 'authenticated', 403);

        return response()->json(['capabilities' => $portal->capabilities($request)]);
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
