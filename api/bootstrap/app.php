<?php

use App\Http\Middleware\NoStoreAuthResponses;
use App\Http\Middleware\PortalStartSession;
use App\Support\PortalUrl;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Symfony\Component\HttpFoundation\Response;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->web(append: [NoStoreAuthResponses::class]);
        // Preserve exact submitted Chat text for bounded validation and idempotent retry.
        $middleware->trimStrings(except: [fn (Request $request): bool => $request->is('api/v1/chat/*', 'api/v1/news', 'api/v1/news/*', 'api/v1/workspace/*/chat/*')]);
        // Signed email links can arrive without Origin or Referer. Apply the
        // native session and CSRF middleware only to browser-session API routes.
        $middleware->group('api.session', [
            EncryptCookies::class,
            AddQueuedCookiesToResponse::class,
            PortalStartSession::class,
            PreventRequestForgery::class,
            NoStoreAuthResponses::class,
        ]);
        $middleware->appendToPriorityList(StartSession::class, PreventRequestForgery::class);
        $middleware->redirectGuestsTo(fn (): string => PortalUrl::path('/login'));
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
        $exceptions->respond(function (Response $response): Response {
            $request = request();
            if ($request->is('api/v1/auth/email/verify/*', 'api/v1/account/email/verify/*')
                && ! $request->expectsJson()
                && in_array($response->getStatusCode(), [401, 403, 409, 422], true)) {
                // Signed recipient URLs never become stored intended destinations or
                // query parameters in frontend recovery navigation.
                if ($request->hasSession()) {
                    $request->session()->forget('url.intended');
                }

                $response = new RedirectResponse($response->getStatusCode() === 401
                    ? PortalUrl::path('/login')
                    : PortalUrl::path($request->is('api/v1/account/email/verify/*') ? '/account/profile?email-change=invalid' : '/verify-email?error=invalid-link'));
            }

            if ($request->is('api/v1/auth/email/verify/*', 'api/v1/account/email/verify/*')) {
                $response->headers->set('Referrer-Policy', 'no-referrer');
            }

            if ($request->is('api/v1/dashboard/*', 'api/v1/operations/*', 'api/v1/chat/*', 'api/v1/news', 'api/v1/news/*', 'api/v1/realtime/*', 'api/v1/auth/*', 'api/v1/account/*', 'api/v1/settings/*', 'api/v1/application', 'api/v1/access', 'api/v1/access/*', 'api/v1/modules', 'api/v1/modules/*', 'api/v1/navigation', 'api/v1/roles', 'api/v1/roles/*', 'api/v1/teams', 'api/v1/teams/*', 'api/v1/workspace', 'api/v1/workspace/*', 'api/v1/users', 'api/v1/users/*', 'api/v1/invitations', 'api/v1/invitations/*', 'api/v1/access-requests', 'api/v1/access-requests/*', 'sanctum/csrf-cookie', 'announcements', 'announcements/*', 'news', 'news/*', 'workspace/*/announcements', 'workspace/*/announcements/*', 'workspace/*/news', 'workspace/*/news/*', 'settings/modules/announcements', 'settings/modules/news')) {
                $response->headers->set('Cache-Control', 'no-store, private');
                $response->headers->set('X-Portal-Url-Prefix', PortalUrl::header());
            }

            return $response;
        });
    })->create();
