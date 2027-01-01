<?php

namespace App\Support;

use Illuminate\Support\Str;

final class CanonicalUserId
{
    public static function valid(mixed $id): bool
    {
        return is_string($id) && $id === strtolower($id) && Str::isUuid($id, 7);
    }

    public static function parse(string $id): string
    {
        abort_unless(self::valid($id), 404);

        return $id;
    }
}
