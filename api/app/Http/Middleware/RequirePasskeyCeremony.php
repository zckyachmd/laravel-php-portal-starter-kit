<?php

namespace App\Http\Middleware;

use App\Services\Auth\PasskeyCeremony;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequirePasskeyCeremony
{
    public function __construct(private readonly PasskeyCeremony $ceremony) {}

    public function handle(Request $request, Closure $next, string $purpose): Response
    {
        $user = $this->ceremony->authorize($request, $purpose);
        if ($request->isMethod('GET')) {
            $this->ceremony->start($request, $purpose, $user);

            return $next($request);
        }

        $this->ceremony->consume($request, $purpose, $user);
        try {
            return $next($request);
        } finally {
            $request->session()->forget(['passkey.verification_options', 'passkey.registration_options']);
        }
    }
}
