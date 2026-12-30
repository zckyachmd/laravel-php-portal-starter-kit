<?php

namespace App\Teams;

use App\Modules\LucideIcons;

final class TeamIcon
{
    public static function normalize(mixed $value): ?string
    {
        return is_string($value) && in_array($value, LucideIcons::KEYS, true) ? $value : null;
    }
}
