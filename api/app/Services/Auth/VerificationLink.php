<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Support\Facades\URL;
use LogicException;

final class VerificationLink
{
    public function forUser(User $user): string
    {
        $path = URL::temporarySignedRoute(
            'verification.verify',
            now()->addMinutes((int) config('auth.verification.expire', 60)),
            ['id' => $user->getKey(), 'hash' => sha1($user->getEmailForVerification())],
            absolute: false,
        );

        // The URL generator signs path and query, never the inbound proxy Host.
        return $this->publicOrigin().$path;
    }

    public function publicOrigin(): string
    {
        $origin = config('app.url');
        if (! is_string($origin) || ! filter_var($origin, FILTER_VALIDATE_URL)
            || preg_match('/[\x00-\x20\x7f]/', $origin)) {
            throw new LogicException('APP_URL must be a valid external application origin.');
        }

        $parts = parse_url($origin);
        if (! is_array($parts) || ! isset($parts['host'], $parts['scheme'])
            || array_key_exists('user', $parts) || array_key_exists('pass', $parts)
            || array_key_exists('query', $parts) || array_key_exists('fragment', $parts)
            || ! in_array($parts['path'] ?? '', ['', '/'], true)) {
            throw new LogicException('APP_URL must contain only scheme, host and optional port.');
        }

        $scheme = strtolower($parts['scheme']);
        $localLoopback = in_array(config('app.env'), ['local', 'testing'], true)
            && in_array(strtolower($parts['host']), ['localhost', '127.0.0.1', '[::1]'], true);
        if ($scheme !== 'https' && ! ($scheme === 'http' && $localLoopback)) {
            throw new LogicException('APP_URL must use HTTPS outside local loopback development.');
        }

        return rtrim($origin, '/');
    }
}
