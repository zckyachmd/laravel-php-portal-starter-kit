<?php

namespace App\Services\Settings;

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Settings\ApplicationSettings;
use App\Settings\AuthenticationSettings;
use App\Settings\BrandingSettings;
use App\Settings\ChatSettings;
use App\Settings\NewsSettings;
use App\Settings\OperationsSettings;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use ReflectionClass;
use ReflectionNamedType;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;
use Spatie\LaravelSettings\Settings;

final class RuntimeSettings
{
    public const MAX_VERSION = 9007199254740990;

    /**
     * @template T of Settings
     *
     * @param  class-string<T>  $class
     * @return T
     */
    public function read(string $class): Settings
    {
        $values = SettingsRepositoryFactory::create()->getPropertiesInGroup($class::group());
        // Validate raw JSON types before typed-property hydration can coerce data.
        $properties = (new ReflectionClass($class))->getProperties(\ReflectionProperty::IS_PUBLIC);
        $expected = [];
        foreach ($properties as $property) {
            if ($property->isStatic()) {
                continue;
            }
            $name = $property->getName();
            $expected[] = $name;
            $type = $property->getType();
            abort_unless($type instanceof ReflectionNamedType && array_key_exists($name, $values), 503, 'Runtime settings are unavailable.');
            $value = $values[$name];
            abort_unless(($value === null && $type->allowsNull()) || match ($type->getName()) {
                'bool' => is_bool($value), 'int' => is_int($value), 'string' => is_string($value), 'array' => is_array($value) && array_is_list($value) && array_filter($value, fn ($item) => ! is_string($item)) === [], default => false,
            }, 503, 'Runtime settings are unavailable.');
        }
        abort_unless(count($expected) === count($values), 503, 'Runtime settings are unavailable.');
        $settings = new $class($values);
        $this->validate($settings);

        return $settings;
    }

    /** @return array{version:int,recovery_epoch:int,invitation_epoch:int} */
    public function revision(string $domain, bool $lock = false): array
    {
        $query = DB::table('portal_settings_revisions')->useWritePdo()->where('domain', $domain);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($row !== null, 503, 'Runtime settings are unavailable.');
        $result = ['version' => (int) $row->version, 'recovery_epoch' => (int) $row->recovery_epoch, 'invitation_epoch' => (int) $row->invitation_epoch];
        abort_if(min($result) < 1 || max($result) > self::MAX_VERSION, 503, 'Runtime settings are unavailable.');

        return $result;
    }

    /** @param array<string,int> $epochs */
    public function advance(string $domain, int $expected, array $epochs = []): int
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        abort_if($expected >= self::MAX_VERSION || max([1, ...array_values($epochs)]) > self::MAX_VERSION, 503, 'Runtime settings are unavailable.');
        abort_unless(DB::table('portal_settings_revisions')->where('domain', $domain)->where('version', $expected)->update(['version' => $expected + 1, 'updated_at' => now(), ...$epochs]) === 1, 409, 'Settings changed. Reload current settings.');

        return $expected + 1;
    }

    /** @param array<string,mixed> $values */
    public function save(Settings $settings, array $values): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        $settings->fill($values);
        $this->validate($settings);
        $settings->save();
    }

    /** @param array<string,mixed> $before @param array<string,mixed> $after */
    public function audit(User $actor, string $domain, int $version, array $before, array $after): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        DB::table('portal_runtime_setting_changes')->insert(['actor_user_id' => $actor->getKey(), 'domain' => $domain, 'version' => $version, 'previous_values' => json_encode($before, JSON_THROW_ON_ERROR), 'values' => json_encode($after, JSON_THROW_ON_ERROR), 'created_at' => now()]);
    }

    private function validate(Settings $settings): void
    {
        if ($settings instanceof ApplicationSettings) {
            abort_unless(filled($settings->name) && mb_strlen($settings->name) <= 100 && mb_strlen($settings->tagline) <= 160
                && ($settings->support_email === null || filter_var($settings->support_email, FILTER_VALIDATE_EMAIL) !== false)
                && ($settings->support_phone === null || SupportPhone::canonical($settings->support_phone))
                && in_array($settings->default_locale, ['en', 'id'], true) && in_array($settings->default_timezone, timezone_identifiers_list(\DateTimeZone::ALL), true)
                && in_array($settings->default_appearance, ['system', 'light', 'dark'], true), 503, 'Runtime settings are unavailable.');
        }
        if ($settings instanceof BrandingSettings) {
            foreach ([$settings->logo_revision, $settings->artwork_revision] as $revision) {
                abort_unless($revision === null || Str::isUuid($revision), 503, 'Runtime settings are unavailable.');
            }
        }
        if ($settings instanceof AuthenticationSettings) {
            abort_unless($settings->password_expiry_days === null || $settings->password_expiry_days >= 1 && $settings->password_expiry_days <= 36500, 503, 'Runtime settings are unavailable.');
            abort_unless($settings->password_min_length >= 12 && $settings->password_min_length <= 64, 503, 'Runtime settings are unavailable.');
            abort_unless(in_array($settings->username_pattern, ['standard', 'alphanumeric', 'underscore', 'hyphen', 'custom'], true) && $settings->username_min_length >= 3 && $settings->username_max_length <= 32 && $settings->username_min_length <= $settings->username_max_length, 503, 'Runtime settings are unavailable.');
            abort_unless(count(array_unique($settings->username_allowed_separators, SORT_REGULAR)) === count($settings->username_allowed_separators) && count($settings->username_allowed_separators) <= 3 && array_filter($settings->username_allowed_separators, fn ($value) => ! in_array($value, ['dot', 'underscore', 'hyphen'], true)) === [], 503, 'Runtime settings are unavailable.');
            abort_unless($settings->username_allowed_separators === UsernamePolicy::separators($settings->username_pattern, $settings->username_allowed_separators), 503, 'Runtime settings are unavailable.');
        }
        if ($settings instanceof NewsSettings) {
            // News access and activation require an explicitly registered ready adapter; delivery remains inert.
            abort_unless(! $settings->email_enabled
                && $settings->default_expiry_days >= 1 && $settings->default_expiry_days <= 365
                && $settings->archive_retention_days >= 30 && $settings->archive_retention_days <= 365, 503, 'Runtime settings are unavailable.');
        }
        if ($settings instanceof ChatSettings) {
            // Direct runtime availability is checked by the shared AddonPolicy and concrete adapter.
            // Unimplemented oversight and delivery flags remain hard fenced.
            abort_unless(! $settings->oversight_enabled
                && ! $settings->push_allowed && ! $settings->email_allowed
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
        if ($settings instanceof OperationsSettings) {
            foreach ([[$settings->analytics_retention_days, 90], [$settings->activity_visibility_days, 90], [$settings->audit_visibility_days, 365], [$settings->export_expiry_hours, 24]] as [$value, $cap]) {
                abort_unless($value >= 1 && $value <= $cap, 503, 'Runtime settings are unavailable.');
            }
        }
    }
}
