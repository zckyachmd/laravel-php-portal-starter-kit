<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class OperationsSettings extends Settings
{
    public bool $analytics_enabled;

    public int $analytics_retention_days;

    public int $activity_visibility_days;

    public int $audit_visibility_days;

    public bool $exports_enabled;

    public int $export_expiry_hours;

    public static function group(): string
    {
        return 'operations';
    }
}
