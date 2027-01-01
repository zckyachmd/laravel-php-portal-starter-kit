<?php

namespace App\Services\Notifications\Push;

final class PushEndpoint
{
    public static function key(string $value, int $length, bool $point = false): bool
    {
        if (! preg_match('/\A[A-Za-z0-9_-]+\z/D', $value) || strlen($value) !== (int) ceil($length * 4 / 3)) {
            return false;
        }
        $decoded = base64_decode(strtr($value, '-_', '+/'), true);

        return is_string($decoded) && strlen($decoded) === $length
            && rtrim(strtr(base64_encode($decoded), '+/', '-_'), '=') === $value
            && (! $point || $decoded[0] === "\x04");
    }

    public static function host(string $endpoint): ?string
    {
        if (strlen($endpoint) > 2048 || ! preg_match('/\A[\x21-\x7e]+\z/D', $endpoint) || ! filter_var($endpoint, FILTER_VALIDATE_URL)) {
            return null;
        }
        $url = parse_url($endpoint);
        if (! is_array($url) || ($url['scheme'] ?? '') !== 'https' || isset($url['user']) || isset($url['pass']) || isset($url['fragment']) || (isset($url['port']) && $url['port'] !== 443) || ! str_starts_with($url['path'] ?? '', '/')) {
            return null;
        }
        $host = $url['host'] ?? '';
        if ($host !== strtolower($host)) {
            return null;
        }
        // Explicit vendor-operated Web Push endpoints only; no arbitrary host or
        // path relay. Endpoint opaque token formats are intentionally bounded.
        $path = $url['path'];
        $query = $url['query'] ?? null;
        if ($host === 'fcm.googleapis.com') {
            return $query === null && preg_match('/\A\/fcm\/send\/[A-Za-z0-9_:.~-]+\z/D', $path) ? $host : null;
        }
        if ($host === 'updates.push.services.mozilla.com') {
            return $query === null && preg_match('/\A\/wpush\/v[12]\/[A-Za-z0-9_-]+\z/D', $path) ? $host : null;
        }
        if (preg_match('/\A[a-z0-9-]+\.push\.apple\.com\z/D', $host)) {
            return $query === null && preg_match('/\A\/[A-Za-z0-9_+~-]+\z/D', $path) ? $host : null;
        }
        if (preg_match('/\A[a-z0-9-]+\.notify\.windows\.com\z/D', $host)) {
            return $path === '/w/' && is_string($query) && $query !== '' ? $host : null;
        }

        return null;
    }

    public static function publicIpv4(string $address): bool
    {
        return filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_GLOBAL_RANGE | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
    }
}
