<?php

namespace App\Http\Controllers\Api\V1;

use App\Jobs\SendPortalPasswordResetLink;
use App\Services\Mail\TransactionalMail;
use App\Services\Settings\AccessSettings;
use Illuminate\Http\Response;
use Illuminate\Support\Str;
use Laravel\Fortify\Http\Requests\SendPasswordResetLinkRequest;

final class PasswordRecoveryController
{
    public function requestLink(SendPasswordResetLinkRequest $request, TransactionalMail $mail, AccessSettings $settings): Response
    {
        $validated = $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);

        // Queue every valid address independently of account existence; the
        // password broker's result is never reflected in the HTTP response.
        $mail->ensureAvailable();
        $policy = $settings->current();
        abort_unless($policy['forgot_password_enabled'] && $policy['reset_email_enabled'], 403, 'Password recovery is unavailable.');
        SendPortalPasswordResetLink::dispatch(Str::lower($validated['email']), $policy['recovery_epoch']);

        return response()->noContent(202);
    }
}
