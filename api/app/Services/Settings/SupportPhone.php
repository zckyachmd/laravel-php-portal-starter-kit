<?php

namespace App\Services\Settings;

/** Accept a human-formatted international public number, and persist only dialable E.164-form digits. */
final class SupportPhone
{
    public static function normalize(string $number): ?string
    {
        if (strlen($number) > 40 || preg_match('/\A\+[1-9][0-9 ()-]*\z/', $number) !== 1) {
            return null;
        }
        $normalized = str_replace([' ', '(', ')', '-'], '', $number);

        return self::canonical($normalized) ? $normalized : null;
    }

    public static function canonical(string $number): bool
    {
        return preg_match('/\A\+[1-9][0-9]{6,14}\z/', $number) === 1;
    }
}
