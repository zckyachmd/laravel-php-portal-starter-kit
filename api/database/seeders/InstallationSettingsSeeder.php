<?php

namespace Database\Seeders;

use App\Enums\Installation\TeamsMode;
use App\Services\Installation\MigrationHistory;
use App\Services\Settings\AppearancePalette;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;

final class InstallationSettingsSeeder extends Seeder
{
    /** @return array<string, array<string, mixed>> */
    public static function defaults(): array
    {
        $name = config('app.name');
        throw_unless(is_string($name) && trim($name) !== '' && mb_strlen(trim($name)) <= 100, RuntimeException::class, 'The application name must contain 1–100 characters.');
        throw_if(config('portal.passkeys_enabled') === true && config('portal.passkeys_capable') !== true, RuntimeException::class, 'Confirm passkey deployment capability before installation.');

        $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
        $days = config('auth.password_lifecycle.expiry_days');
        $expiry = is_int($days) && $days >= 1 && $days <= 36500 ? $days : null;

        return [
            'application' => [
                'name' => trim($name), 'tagline' => 'Member workspace', 'support_email' => null, 'support_phone' => null,
                'default_locale' => 'en', 'default_timezone' => 'Asia/Jakarta', 'default_appearance' => 'system',
                'locale_locked' => false, 'timezone_locked' => false,
            ],
            'application_appearance' => AppearancePalette::properties(AppearancePalette::defaults()),
            'branding' => ['logo_revision' => null, 'artwork_revision' => null, 'upload_enabled' => config('app.branding.upload_enabled') === true],
            'navigation' => ['tree' => null],
            'profile' => ['cover_upload_enabled' => config('app.profile.cover_upload_enabled') === true],
            'authentication' => [
                'force_mfa' => config('portal.mfa_required', false) !== false, 'password_expiry_days' => $expiry,
                'allow_username_sign_in' => true, 'allow_username_edit' => true, 'username_pattern' => 'standard',
                'username_min_length' => 3, 'username_max_length' => 32,
                'username_allowed_separators' => ['dot', 'underscore', 'hyphen'],
                'password_min_length' => 8, 'password_require_uppercase' => false, 'password_require_lowercase' => false,
                'password_require_digit' => false, 'password_require_symbol' => false,
                'passkeys_enabled' => config('portal.passkeys_enabled') === true,
                'forgot_password_enabled' => config('portal.forgot_password_enabled') === true,
                'reset_email_enabled' => config('portal.reset_email_enabled') === true,
            ],
            'admission' => ['registration_enabled' => config('portal.registration_enabled') === true, 'invitation_enabled' => config('portal.invitation_enabled') === true],
            'operations' => [
                'analytics_enabled' => config('operations.analytics_enabled', false) === true, 'analytics_retention_days' => 90,
                'activity_visibility_days' => 90, 'audit_visibility_days' => 365,
                'exports_enabled' => config('operations.exports_enabled', true) === true, 'export_expiry_hours' => 24,
            ],
            'chat' => [
                'enabled' => false, 'dm_enabled' => true, 'team_channels_enabled' => $teams,
                'recipient_policy' => 'all_eligible', 'message_max_characters' => 4000,
                'account_messages_per_minute' => 30, 'conversation_messages_per_minute' => 20,
                'channel_max_participants' => 100, 'team_max_channels' => 50, 'message_max_mentions' => 10,
                'edit_window_minutes' => 15, 'author_delete_enabled' => true, 'markdown_enabled' => true,
                'links_enabled' => false, 'retention_days' => 90, 'push_allowed' => false, 'email_allowed' => false,
                'notification_category' => 'dm_mentions', 'oversight_enabled' => false,
            ],
            'chat_spaces' => ['channels_enabled' => false, 'private_groups_enabled' => false, 'max_private_groups' => 20, 'invitation_expiry_days' => 7],
            'announcements' => ['enabled' => false, 'default_expiry_days' => 30, 'archive_retention_days' => 180, 'push_enabled' => false, 'email_enabled' => false],
        ];

    }

    public function run(): void
    {
        throw_unless(DB::transactionLevel() > 0, RuntimeException::class, 'Use DatabaseSeeder for atomic initialization.');
        $history = app(MigrationHistory::class);
        $history->assertPristine(app(Migrator::class));
        $history->assertEmptyApplicationTables();
        $repository = SettingsRepositoryFactory::create();
        foreach (self::defaults() as $group => $values) {
            foreach ($values as $key => $value) {
                $repository->createProperty($group, $key, $value);
            }
        }
    }
}
