<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class ApplicationAppearanceSettings extends Settings
{
    public string $template;

    public ?string $light_main;

    public ?string $light_background;

    public ?string $light_text;

    public ?string $light_borders;

    public ?string $dark_main;

    public ?string $dark_background;

    public ?string $dark_text;

    public ?string $dark_borders;

    public static function group(): string
    {
        return 'application_appearance';
    }
}
