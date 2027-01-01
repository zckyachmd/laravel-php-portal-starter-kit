<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class NavigationSettings extends Settings
{
    /** @phpstan-var list<array<string, mixed>>|null */
    public ?array $tree;

    public static function group(): string
    {
        return 'navigation';
    }
}
