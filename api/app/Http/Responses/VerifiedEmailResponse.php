<?php

namespace App\Http\Responses;

use App\Access\InvitationService;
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
        if ($request->wantsJson()) {
            return response()->noContent();
        }
        $continuation = app(InvitationService::class)->hasPreparedIntent($request) ? '&invitation=continue' : '';

        return new RedirectResponse(PortalUrl::path('/verify-email?verified=1'.$continuation));
    }
}
