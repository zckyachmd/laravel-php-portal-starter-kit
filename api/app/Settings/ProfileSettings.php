<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class ProfileSettings extends Settings
{
    public bool $cover_upload_enabled;

    public static function group(): string
    {
        return 'profile';
    }
}
