<?php

namespace App\Support;

use LogicException;

final class PortalUrl
{
    public static function prefix(): string
    {
        $prefix = config('portal.url_prefix', '');

        if (! is_string($prefix)) {
            throw new LogicException('PORTAL_URL_PREFIX must be an empty string or a canonical path prefix.');
        }

        if ($prefix === '') {
            return '';
        }

        if (! preg_match('/\A(?:\/[a-z0-9][a-z0-9_-]*)+\z/', $prefix)
            || in_array(explode('/', $prefix)[1], ['api', 'sanctum', 'up'], true)) {
            throw new LogicException('PORTAL_URL_PREFIX must be a canonical path outside /api, /sanctum and /up.');
        }

        return $prefix;
    }

    public static function path(string $path): string
    {
        if (! str_starts_with($path, '/') || str_starts_with($path, '//')
            || preg_match('/[\x00-\x20\x7f\\\\]/', $path)) {
            throw new LogicException('Portal destinations must be same-origin relative paths.');
        }

        return self::prefix().$path;
    }

    public static function header(): string
    {
        return self::prefix() ?: '/';
    }
}
