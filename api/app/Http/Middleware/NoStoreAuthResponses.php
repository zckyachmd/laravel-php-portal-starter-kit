<?php

namespace App\Http\Middleware;

use App\Support\PortalUrl;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class NoStoreAuthResponses
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        if ($request->is('api/v1/dashboard/*', 'api/v1/operations/*', 'api/v1/chat/*', 'api/v1/news', 'api/v1/news/*', 'api/v1/realtime/*', 'api/v1/auth/*', 'api/v1/account/*', 'api/v1/settings/*', 'api/v1/application', 'api/v1/access', 'api/v1/access/*', 'api/v1/modules', 'api/v1/modules/*', 'api/v1/navigation', 'api/v1/roles', 'api/v1/roles/*', 'api/v1/teams', 'api/v1/teams/*', 'api/v1/workspace', 'api/v1/workspace/*', 'api/v1/users', 'api/v1/users/*', 'api/v1/invitations', 'api/v1/invitations/*', 'api/v1/access-requests', 'api/v1/access-requests/*', 'sanctum/csrf-cookie', 'announcements', 'announcements/*', 'news', 'news/*', 'workspace/*/announcements', 'workspace/*/announcements/*', 'workspace/*/news', 'workspace/*/news/*', 'settings/modules/announcements', 'settings/modules/news')) {
            $response->headers->set('Cache-Control', 'no-store, private');
            $response->headers->set('X-Portal-Url-Prefix', PortalUrl::header());
        }

        if ($request->is('api/v1/auth/email/verify/*', 'api/v1/account/email/verify/*')) {
            $response->headers->set('Referrer-Policy', 'no-referrer');
        }

        return $response;
    }
}
