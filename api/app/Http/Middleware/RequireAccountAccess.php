<?php

namespace App\Http\Middleware;

use App\Services\Auth\PortalSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Explicit own-account self-service boundary; never grant App Console entry. */
final class RequireAccountAccess
{
    public function __construct(private readonly PortalSession $portal) {}

    public function handle(Request $request, Closure $next): Response
    {
        $state = $this->portal->state($request);
        abort_unless($this->portal->user() !== null, 401);
        abort_unless(in_array($state, ['authenticated', 'team_workspace'], true), 403);

        return $next($request);
    }
}
