<?php

namespace App\Http\Responses;

use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Laravel\Fortify\Contracts\PasswordResetResponse;

final class PortalPasswordResetResponse implements PasswordResetResponse
{
    /** @param Request $request */
    public function toResponse($request): Response
    {
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
