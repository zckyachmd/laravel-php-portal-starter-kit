<?php

namespace App\Http\Middleware;

use App\Services\Auth\PortalSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequirePortalAccess
{
    public function __construct(private readonly PortalSession $portal) {}

    public function handle(Request $request, Closure $next): Response
    {
        $state = $this->portal->state($request);
        abort_if($this->portal->user() === null, 401);
        abort_unless($state === 'authenticated', 403);

        return $next($request);
    }
}
