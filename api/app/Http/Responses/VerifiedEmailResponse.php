<?php

namespace App\Http\Responses;

use App\Auth\PortalUrl;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Laravel\Fortify\Contracts\VerifyEmailResponse;
use Symfony\Component\HttpFoundation\Response;

final class VerifiedEmailResponse implements VerifyEmailResponse
{
    /** @param Request $request */
    public function toResponse($request): Response
    {
        return $request->wantsJson()
            ? response()->noContent()
            : new RedirectResponse(PortalUrl::path('/verify-email?verified=1'));
    }
}
