<?php

namespace App\Chat\Messaging;

use Illuminate\Support\Str;

/** Short retry lifetime, well inside the minimum seven-day message retention. */
final class ChatOperationId
{
    private const MAX_AGE_MS = 600000;

    private const FUTURE_SKEW_MS = 30000;

    public static function validate(string $value, int $nowMs): string
    {
        if (! Str::isUuid($value, 7)) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }
        $canonical = strtolower($value);
        // RFC 9562 UUIDv7 uses the first 48 bits as Unix milliseconds.
        $timestamp = hexdec(substr(str_replace('-', '', $canonical), 0, 12));
        if ($timestamp < $nowMs - self::MAX_AGE_MS || $timestamp > $nowMs + self::FUTURE_SKEW_MS) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }

        return $canonical;
    }
}
