<?php

namespace App\Http\Controllers\Api\V1;

use App\Models\User;
use App\Services\Account\PendingEmailChange;
use App\Services\Auth\PortalSession;
use App\Support\PortalUrl;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

final class AccountEmailController
{
    public function __construct(private readonly PortalSession $portal, private readonly PendingEmailChange $pending) {}

    public function resend(Request $request): Response
    {
        $this->pending->resend($request, $this->user());

        return response()->noContent();
    }

    public function cancel(Request $request): Response
    {
        $this->pending->cancel($request, $this->user());

        return response()->noContent();
    }

    public function verify(Request $request, string $id, string $hash): SymfonyResponse
    {
        $this->pending->verify($request, $this->user(), $id, $hash);

        return $request->wantsJson() ? response()->noContent() : new RedirectResponse(PortalUrl::path('/account/profile?email-change=verified'));
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }
}
