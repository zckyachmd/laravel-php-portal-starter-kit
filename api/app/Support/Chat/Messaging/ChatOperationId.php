<?php

namespace App\Support\Chat\Messaging;

use App\Enums\Chat\ChatMessageWriteDenial;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use Illuminate\Support\Carbon;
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
        if ($timestamp <= $nowMs - self::MAX_AGE_MS || $timestamp > $nowMs + self::FUTURE_SKEW_MS) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }

        return $canonical;
    }

    /** Call only after validate; retain protected receipt no longer than the operation retry window. */
    public static function validUntil(string $canonical): Carbon
    {
        $timestamp = (int) hexdec(substr(str_replace('-', '', $canonical), 0, 12));

        return Carbon::createFromTimestampMs($timestamp + self::MAX_AGE_MS, 'UTC');
    }
}
