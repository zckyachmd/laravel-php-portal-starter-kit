<?php

namespace App\Http\Middleware;

use App\Services\Auth\PortalSession;
use App\Services\Telemetry\OperationsTelemetry;
use Closure;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Illuminate\Session\TokenMismatchException;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

final class CollectOperationsTelemetry
{
    public function __construct(private readonly OperationsTelemetry $metrics, private readonly PortalSession $portal) {}

    public function handle(Request $request, Closure $next): Response
    {
        $route = $request->route();
        if (! $this->metrics->enabled() || ! $route instanceof Route || ! isset(OperationsTelemetry::ROUTES[$template = $request->getMethod().' '.$route->uri()])) {
            return $next($request);
        }
        $start = hrtime(true);
        try {
            $response = $next($request);
            $this->record($request, $template, $response->getStatusCode(), $start);

            return $response;
        } catch (Throwable $error) {
            $status = match (true) {
                $error instanceof HttpExceptionInterface => $error->getStatusCode(),
                $error instanceof HttpResponseException => $error->getResponse()->getStatusCode(),
                $error instanceof ValidationException => 422,
                $error instanceof AuthenticationException => 401,
                $error instanceof AuthorizationException => 403,
                $error instanceof ModelNotFoundException => 404,
                $error instanceof TokenMismatchException => 419,
                default => 500,
            };
            $this->record($request, $template, $status, $start);

            throw $error;
        }
    }

    private function record(Request $request, string $template, int $status, int|float $start): void
    {
        try {
            $user = $this->portal->user();
            if ($user === null || ! $user->isActive() || ! $user->hasVerifiedEmail() || ! in_array($this->portal->state($request), ['authenticated', 'team_workspace'], true)) {
                return;
            }
            $team = $request->route('team');
            // Do not create buckets for invented or forbidden Team identifiers.
            if (in_array($status, [401, 403, 404, 419, 429], true) || ($team !== null && (! is_string($team) || ! Str::isUuid($team)))) {
                return;
            }
            $this->metrics->collect($template, $team ?? 'app', $user, $status, max(0, (int) ((hrtime(true) - $start) / 1000000)));
        } catch (Throwable) {
            // Metrics must not change response behavior.
        }
    }
}
