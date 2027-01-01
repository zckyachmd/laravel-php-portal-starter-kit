<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class AdmissionSettings extends Settings
{
    public bool $registration_enabled;

    public bool $invitation_enabled;

    public static function group(): string
    {
        return 'admission';
    }
}
