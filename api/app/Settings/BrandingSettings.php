<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class BrandingSettings extends Settings
{
    public ?string $logo_revision;

    public ?string $artwork_revision;

    public bool $upload_enabled;

    public static function group(): string
    {
        return 'branding';
    }
}
