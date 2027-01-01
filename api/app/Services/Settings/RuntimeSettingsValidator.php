<?php

namespace App\Services\Settings;

use App\Enums\Installation\TeamsMode;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\NavigationTree;
use App\Settings\AnnouncementSettings;
use App\Settings\ApplicationAppearanceSettings;
use App\Settings\ApplicationSettings;
use App\Settings\AuthenticationSettings;
use App\Settings\BrandingSettings;
use App\Settings\ChatSettings;
use App\Settings\ChatSpacesSettings;
use App\Settings\NavigationSettings;
use App\Settings\OperationsSettings;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\LaravelSettings\Settings;

final class RuntimeSettingsValidator
{
    public function validate(Settings $settings): void
    {
        if ($settings instanceof NavigationSettings && $settings->tree !== null) {
            try {
                app(NavigationTree::class)->validate($settings->tree);
            } catch (ValidationException) {
                abort(503, 'Navigation settings are unavailable.');
            }
        }
        if ($settings instanceof ApplicationSettings) {
            abort_unless(filled($settings->name) && mb_strlen($settings->name) <= 100 && mb_strlen($settings->tagline) <= 160
                && ($settings->support_email === null || filter_var($settings->support_email, FILTER_VALIDATE_EMAIL) !== false)
                && ($settings->support_phone === null || SupportPhone::canonical($settings->support_phone))
                && in_array($settings->default_locale, ['en', 'id'], true) && in_array($settings->default_timezone, timezone_identifiers_list(\DateTimeZone::ALL), true)
                && in_array($settings->default_appearance, ['system', 'light', 'dark'], true), 503, 'Runtime settings are unavailable.');
        }
        if ($settings instanceof ApplicationAppearanceSettings) {
            abort_unless(AppearancePalette::normalize(AppearancePalette::fromSettings($settings)) !== null, 503, 'Runtime settings are unavailable.');
        }
        if ($settings instanceof BrandingSettings) {
            foreach ([$settings->logo_revision, $settings->artwork_revision] as $revision) {
                abort_unless($revision === null || Str::isUuid($revision), 503, 'Runtime settings are unavailable.');
            }
        }
        if ($settings instanceof AuthenticationSettings) {
            abort_unless($settings->password_expiry_days === null || $settings->password_expiry_days >= 1 && $settings->password_expiry_days <= 36500, 503, 'Runtime settings are unavailable.');
            abort_unless($settings->password_min_length >= PasswordPolicy::MIN_LENGTH && $settings->password_min_length <= PasswordPolicy::MAX_LENGTH, 503, 'Runtime settings are unavailable.');
            abort_unless(in_array($settings->username_pattern, ['standard', 'alphanumeric', 'underscore', 'hyphen', 'custom'], true) && $settings->username_min_length >= 3 && $settings->username_max_length <= 32 && $settings->username_min_length <= $settings->username_max_length, 503, 'Runtime settings are unavailable.');
            abort_unless(count(array_unique($settings->username_allowed_separators, SORT_REGULAR)) === count($settings->username_allowed_separators) && count($settings->username_allowed_separators) <= 3 && array_filter($settings->username_allowed_separators, fn ($value) => ! in_array($value, ['dot', 'underscore', 'hyphen'], true)) === [], 503, 'Runtime settings are unavailable.');
            abort_unless($settings->username_allowed_separators === UsernamePolicy::separators($settings->username_pattern, $settings->username_allowed_separators), 503, 'Runtime settings are unavailable.');
        }
        if ($settings instanceof AnnouncementSettings) {
            // News access and activation require an explicitly registered ready adapter; delivery remains inert.
            abort_unless($settings->default_expiry_days >= 1 && $settings->default_expiry_days <= 365
                && $settings->archive_retention_days >= 30 && $settings->archive_retention_days <= 365, 503, 'Runtime settings are unavailable.');
        }
        if ($settings instanceof ChatSettings) {
            // Direct runtime availability is checked by the shared AddonPolicy and concrete adapter.
            // Unimplemented oversight and delivery flags remain hard fenced.
            abort_unless(! $settings->oversight_enabled
                && ! $settings->email_allowed
                && $settings->recipient_policy === 'all_eligible'
                && in_array($settings->notification_category, ['dm_mentions', 'all_messages'], true)
                && (! $settings->team_channels_enabled || app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace), 503, 'Chat settings are unavailable.');
            foreach ([
                [$settings->message_max_characters, 256, 8000],
                [$settings->account_messages_per_minute, 5, 60],
                [$settings->conversation_messages_per_minute, 3, 30],
                [$settings->channel_max_participants, 2, 200],
                [$settings->team_max_channels, 1, 100],
                [$settings->message_max_mentions, 0, 20],
                [$settings->edit_window_minutes, 0, 60],
                [$settings->retention_days, 7, 365],
            ] as [$value, $minimum, $maximum]) {
                abort_unless($value >= $minimum && $value <= $maximum, 503, 'Chat settings are unavailable.');
            }
            abort_unless($settings->conversation_messages_per_minute <= $settings->account_messages_per_minute, 503, 'Chat settings are unavailable.');
        }
        if ($settings instanceof ChatSpacesSettings) {
            abort_unless($settings->max_private_groups >= 1 && $settings->max_private_groups <= 50
                && $settings->invitation_expiry_days >= 1 && $settings->invitation_expiry_days <= 30, 503, 'Chat settings are unavailable.');
        }
        if ($settings instanceof OperationsSettings) {
            foreach ([[$settings->analytics_retention_days, 90], [$settings->activity_visibility_days, 90], [$settings->audit_visibility_days, 365], [$settings->export_expiry_hours, 24]] as [$value, $cap]) {
                abort_unless($value >= 1 && $value <= $cap, 503, 'Runtime settings are unavailable.');
            }
        }
    }
}
