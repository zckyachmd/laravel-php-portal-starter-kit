<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\InvitationService;
use App\Access\RegistrationDefaultAccess;
use App\Auth\AccessSettings;
use App\Auth\PasswordLifecycle;
use App\Auth\PortalSession;
use App\Auth\ProfileAvatar;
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
        $state = $portal->state($request);
        $user = $portal->user();
        $reason = $state === 'password_change_required' && $user ? app(PasswordLifecycle::class)->reason($user) : null;
        abort_if($state === 'password_change_required' && $reason === null, 409);

        return response()->json([
            ...($reason === null ? [] : ['password_change_reason' => $reason]),
            'state' => $state,
            ...($state === 'access_required' && $user !== null && app(RegistrationDefaultAccess::class)->pending($user) ? ['default_access_pending' => true] : []),
            'user' => $user ? [
                'id' => (string) $user->getKey(),
                'name' => $user->name,
                'username' => $user->username,
                'email' => $user->email,
                'email_verified' => $user->hasVerifiedEmail(),
                'access_revision' => (int) $user->access_revision,
                'avatar_revision' => in_array($state, ['authenticated', 'team_workspace'], true) ? app(ProfileAvatar::class)->savedRevision($user) : null,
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

    public function cancelChallenge(Request $request, PortalSession $portal): Response
    {
        abort_if($portal->user() !== null, 409, 'Already signed in.');
        $portal->clearChallenge($request);
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
