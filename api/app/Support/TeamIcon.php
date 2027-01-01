<?php

namespace App\Support;

use App\Services\Modules\LucideIcons;

final class TeamIcon
{
    public static function normalize(mixed $value): ?string
    {
        return is_string($value) && in_array($value, LucideIcons::KEYS, true) ? $value : null;
    }
}
