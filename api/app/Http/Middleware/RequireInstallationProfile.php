<?php

namespace App\Http\Middleware;

use App\Services\Installation\InstallationProfile;
use Closure;
use Illuminate\Http\Request;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

final class RequireInstallationProfile
{
    public function __construct(private readonly InstallationProfile $profile) {}

    public function handle(Request $request, Closure $next): Response
    {
        try {
            $this->profile->verifyMarker();
        } catch (RuntimeException $exception) {
            return response()->json(['message' => 'The installed product profile is unavailable. Contact the administrator.'], 503, ['Cache-Control' => 'no-store, private']);
        }

        return $next($request);
    }
}
