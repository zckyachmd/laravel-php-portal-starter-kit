<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Contracts\Cache\Factory as CacheFactory;
use Illuminate\Contracts\Session\Session;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Session\SessionManager;
use Symfony\Component\HttpFoundation\Response;

/** Native session lifecycle; unchanged presence and background access checks are not user activity. */
final class PortalStartSession extends StartSession
{
    public function __construct(SessionManager $manager, CacheFactory $cache)
    {
        parent::__construct($manager, fn () => $cache);
    }

    /** @param Session $session */
    protected function handleStatefulRequest(Request $request, $session, Closure $next): Response
    {
        $presence = $request->isMethod('POST') && $request->routeIs('api.v1.realtime.presence');
        $backgroundAccess = $request->isMethod('GET') && $request->routeIs('api.v1.auth.session')
            && $request->query('background') === '1';
        $typingRead = $request->isMethod('GET') && $request->routeIs('api.v1.chat.typing.show', 'api.v1.workspace.chat.typing.show', 'api.v1.workspace.chat.spaces.typing.show');
        if (! $presence && ! $backgroundAccess && ! $typingRead) {
            return parent::handleStatefulRequest($request, $session, $next);
        }

        $request->setLaravelSession($this->startSession($request, $session));
        $this->collectGarbage($session);
        $id = $session->getId();
        $attributes = $session->all();

        $response = $next($request);

        // Preserve genuine security-state mutations (including invalidation),
        // but never slide the cookie or storage expiry for an unchanged check.
        if ($session->getId() !== $id || $session->all() !== $attributes) {
            $this->addCookieToResponse($response, $session);
            $this->saveSession($request);
        }

        return $response;
    }
}
