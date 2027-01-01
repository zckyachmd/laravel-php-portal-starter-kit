<?php

namespace App\Services\Auth;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Fortify\LoginRateLimiter;

final class PortalLoginRateLimiter extends LoginRateLimiter
{
    protected function resolveUser(Request $request): ?Authenticatable
    {
        $identifier = LoginIdentifier::fromRequest($request);
        if ($identifier === null || $identifier === '') {
            return null;
        }

        return Auth::createUserProvider('users')?->retrieveByCredentials([
            LoginIdentifier::column($identifier) => $identifier,
        ]);
    }
}
