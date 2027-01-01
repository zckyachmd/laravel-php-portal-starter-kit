<?php

namespace App\Http\Middleware;

use App\Services\Teams\TeamWorkspaceAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequireTeamWorkspace
{
    public function __construct(private readonly TeamWorkspaceAccess $workspace) {}

    public function handle(Request $request, Closure $next): Response
    {
        $this->workspace->actor($request);

        return $next($request);
    }
}
