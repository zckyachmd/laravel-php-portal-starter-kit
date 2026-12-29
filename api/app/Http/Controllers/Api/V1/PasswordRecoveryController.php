<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\AccessSettings;
use App\Jobs\SendPortalPasswordResetLink;
use Illuminate\Http\Response;
use Illuminate\Support\Str;
use Laravel\Fortify\Http\Requests\SendPasswordResetLinkRequest;

final class PasswordRecoveryController
{
    public function requestLink(SendPasswordResetLinkRequest $request): Response
    {
        $validated = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);

        // Queue every valid address independently of account existence; the
        // password broker's result is never reflected in the HTTP response.
        abort_if(app()->environment('production') && config('queue.default') === 'sync', 503, 'Password recovery is temporarily unavailable.');
        $policy = app(AccessSettings::class)->current();
        abort_unless($policy['forgot_password_enabled'] && $policy['reset_email_enabled'], 403, 'Password recovery is unavailable.');
        SendPortalPasswordResetLink::dispatch(Str::lower($validated['email']), $policy['recovery_epoch']);

        return response()->noContent(202);
    }
}
