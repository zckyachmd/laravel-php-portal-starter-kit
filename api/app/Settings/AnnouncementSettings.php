<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class AnnouncementSettings extends Settings
{
    public bool $enabled;

    public int $default_expiry_days;

    public int $archive_retention_days;

    public bool $push_enabled;

    public bool $email_enabled;

    public static function group(): string
    {
        return 'announcements';
    }
}
