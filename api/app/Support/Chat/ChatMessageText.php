<?php

namespace App\Support\Chat;

use InvalidArgumentException;
use SensitiveParameter;

/**
 * Bounded plaintext validation only. No parser or renderer is registered.
 * A later safe-token renderer must never emit raw HTML or remote embeds.
 */
final class ChatMessageText
{
    public const MAX_BYTES = 32000;

    public static function validate(#[SensitiveParameter] string $text, int $characterLimit): void
    {
        if ($characterLimit < 256 || $characterLimit > 8000
            || strlen($text) > self::MAX_BYTES
            || ! mb_check_encoding($text, 'UTF-8')
            || mb_strlen($text, 'UTF-8') > $characterLimit
            || preg_match('/\A\s*\z/u', $text) === 1
            || preg_match('/(?![\t\r\n])\p{Cc}/u', $text) === 1
            || preg_match('/<\s*[\/?!]?[[:alpha:]]/u', $text) === 1
            || str_contains($text, '![')) {
            // Never expose submitted text, even on validation failure.
            throw new InvalidArgumentException('Invalid chat message.');
        }
    }
}
