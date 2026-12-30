<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class ApplicationSettings extends Settings
{
    public string $name;

    public string $tagline;

    public ?string $support_email;

    public ?string $support_phone;

    public string $default_locale;

    public string $default_timezone;

    public string $default_appearance;

    public bool $locale_locked;

    public bool $timezone_locked;

    public static function group(): string
    {
        return 'application';
    }
}
