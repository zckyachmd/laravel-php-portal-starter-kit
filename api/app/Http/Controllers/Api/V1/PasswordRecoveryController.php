<?php

namespace App\Http\Controllers\Api\V1;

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
        SendPortalPasswordResetLink::dispatch(Str::lower($validated['email']));

        return response()->noContent(202);
    }
}
