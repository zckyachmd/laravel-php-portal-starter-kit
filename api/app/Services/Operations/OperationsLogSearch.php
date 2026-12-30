<?php

namespace App\Services\Operations;

use Illuminate\Database\Query\Builder;

final class OperationsLogSearch
{
    public const ACTORS = ['account', 'system'];

    public const TARGETS = ['account', 'role', 'policy', 'settings', 'navigation', 'export', 'member', 'join_code', 'team', 'invitation', 'request', 'announcement'];

    // Only fields already presented by the normalized audit detail. No dynamic
    // JSON paths or before/after text are accepted from the caller.
    public const SETTINGS_BOOLEAN = [
        'force_mfa', 'passkeys_enabled', 'allow_username_sign_in', 'allow_username_edit',
        'password_require_uppercase', 'password_require_lowercase', 'password_require_digit',
        'password_require_symbol', 'analytics_enabled', 'exports_enabled', 'default_access_enabled', 'enabled', 'push_enabled',
    ];

    public const SETTINGS_INTEGER = [
        'password_expiry_days', 'password_min_length', 'username_min_length', 'username_max_length',
        'rules_count', 'analytics_retention_days', 'activity_visibility_days', 'audit_visibility_days', 'export_expiry_hours',
        'default_access_generation', 'default_access_role_count', 'default_expiry_days', 'archive_retention_days',
    ];

    public const APP_BOOLEAN = ['locale_locked', 'timezone_locked', 'branding_upload_enabled', 'profile_cover_upload_enabled'];

    public const ACCESS_BOOLEAN = ['registration_enabled', 'forgot_password_enabled', 'reset_email_enabled', 'invitation_enabled'];

    public static function keys(): array
    {
        return [
            'role.name', 'role.description', 'team.access_requests_open',
            ...array_map(fn ($field) => 'settings.'.$field, [...self::SETTINGS_BOOLEAN, ...self::SETTINGS_INTEGER, ...self::APP_BOOLEAN, ...self::ACCESS_BOOLEAN]),
        ];
    }

    /** Apply a predicate only to the code-owned source containing this change. */
    public static function changed(Builder $query, string $source, string $key): void
    {
        $field = str_starts_with($key, 'settings.') ? substr($key, 9) : null;
        if ($source === 'role' && in_array($key, ['role.name', 'role.description'], true)) {
            $field = substr($key, 5);
            self::jsonDifference($query, 'e.previous->'.$field, 'e.current->'.$field, requireNonNull: $field === 'name');

            return;
        }
        if ($source === 'team' && $key === 'team.access_requests_open') {
            self::jsonDifference($query, 'e.details->before->access_requests_open', 'e.details->after->access_requests_open', requireNonNull: true, boolean: true);

            return;
        }
        if ($source === 'settings_auth' && $field === 'force_mfa' || $source === 'settings_access' && in_array($field, self::ACCESS_BOOLEAN, true)) {
            $query->whereColumn('e.previous_'.$field, '<>', 'e.'.$field);

            return;
        }
        if ($source === 'settings_runtime' && in_array($field, [...self::SETTINGS_BOOLEAN, ...self::SETTINGS_INTEGER], true)) {
            self::jsonDifference($query, 'e.previous_values->'.$field, 'e.values->'.$field, boolean: in_array($field, self::SETTINGS_BOOLEAN, true));

            return;
        }
        if ($source === 'settings_app' && in_array($field, self::APP_BOOLEAN, true)) {
            self::jsonDifference($query, 'e.previous_values->'.$field, 'e.values->'.$field, boolean: true);

            return;
        }
        // A field unsupported by this projection source contributes no rows.
        $query->whereRaw('1 = 0');
    }

    private static function jsonDifference(Builder $query, string $before, string $after, bool $requireNonNull = false, bool $boolean = false): void
    {
        $grammar = $query->getGrammar();
        $left = $grammar->wrap($before);
        $right = $grammar->wrap($after);
        $query->whereJsonContainsKey($before)->whereJsonContainsKey($after);
        if ($requireNonNull) {
            $query->whereNotNull($before)->whereNotNull($after);
        }
        if ($boolean) {
            $normalize = fn ($value) => "CASE WHEN CAST($value AS TEXT) IN ('1', 'true', 't') THEN 1 WHEN CAST($value AS TEXT) IN ('0', 'false', 'f') THEN 0 ELSE NULL END";
            $left = $normalize($left);
            $right = $normalize($right);
        }
        $query->whereRaw("$left IS DISTINCT FROM $right");
    }
}
