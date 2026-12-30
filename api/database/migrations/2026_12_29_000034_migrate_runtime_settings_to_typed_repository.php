<?php

use App\Modules\RuntimeSettingsNavigationActivation;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AdmissionSettings;
use App\Settings\ApplicationSettings;
use App\Settings\AuthenticationSettings;
use App\Settings\BrandingSettings;
use App\Settings\OperationsSettings;
use App\Settings\ProfileSettings;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(fn () => $this->migrateValues());
    }

    private function migrateValues(): void
    {
        if (! Schema::hasColumn('users', 'passkey_factor_required') || ! DB::table('migrations')->where('migration', '2026_12_29_000033_separate_passkey_sign_in_purpose')->exists()) {
            throw new RuntimeException('Apply the reviewed passkey-purpose migration before runtime settings cutover.');
        }
        $legacy = ['portal_application_settings', 'portal_authentication_settings'];
        foreach (Schema::getTables() as $table) {
            foreach (Schema::getForeignKeys($table['schema_qualified_name'] ?? $table['name']) as $foreign) {
                if (in_array($foreign['foreign_table'], $legacy, true)) {
                    throw new RuntimeException('Unexpected foreign key references a legacy current settings table; review before cutover.');
                }
            }
        }
        $application = DB::table('portal_application_settings')->where('id', 1)->first();
        $authentication = DB::table('portal_authentication_settings')->where('id', 1)->first();
        if ($application === null || $authentication === null) {
            throw new RuntimeException('Existing runtime settings are missing. Restore the reviewed installation before migration.');
        }
        $bool = fn ($value): bool => match ($value) {
            true, 1, '1', 't', 'true' => true,
            false, 0, '0', 'f', 'false' => false,
            default => throw new RuntimeException('Existing runtime settings contain an invalid boolean.'),
        };
        $revision = function ($value): int {
            $number = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 9007199254740990]]);
            if ($number === false) {
                throw new RuntimeException('Existing runtime settings revision is invalid.');
            }

            return $number;
        };
        $expiry = $authentication->password_expiry_days;
        if ($expiry !== null && ($expiry = filter_var($expiry, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 36500]])) === false) {
            throw new RuntimeException('Existing password expiry policy is invalid.');
        }
        if (config('portal.passkeys_enabled') === true && config('portal.passkeys_capable') !== true) {
            throw new RuntimeException('Existing passkeys were enabled. Explicitly confirm the deployment capability before cutover.');
        }
        // Preserve the old effective deployment flags once; subsequent writes are DB only.
        $name = $application->name;
        $freshBootstrap = config('portal.installation_bootstrap_version') === 'settings-v1' && ! DB::table('users')->exists() && ! DB::table('portal_application_setting_changes')->exists() && $application->name === 'Portal' && (int) $application->version === 1;
        if ($freshBootstrap) {
            $bootstrapName = config('app.bootstrap_application_name');
            if (! is_string($bootstrapName) || trim($bootstrapName) === '' || mb_strlen($bootstrapName) > 100) {
                throw new RuntimeException('Explicit new installation application name is invalid.');
            }
            $name = trim($bootstrapName);
        }
        $groups = [
            'application' => [
                'name' => $name, 'tagline' => $application->tagline, 'support_email' => $application->support_email, 'support_phone' => null,
                'default_locale' => $application->default_locale, 'default_timezone' => $application->default_timezone,
                'default_appearance' => $application->default_appearance, 'locale_locked' => $bool($application->locale_locked), 'timezone_locked' => $bool($application->timezone_locked),
            ],
            'branding' => ['logo_revision' => $application->logo_revision, 'artwork_revision' => $application->artwork_revision, 'upload_enabled' => config('app.branding.upload_enabled') === true],
            'profile' => ['cover_upload_enabled' => config('app.profile.cover_upload_enabled') === true],
            'authentication' => [
                'force_mfa' => $bool($authentication->force_mfa), 'password_expiry_days' => $expiry, 'allow_username_sign_in' => true,
                'allow_username_edit' => true, 'username_pattern' => 'standard', 'username_min_length' => 3, 'username_max_length' => 32, 'username_allowed_separators' => ['dot', 'underscore', 'hyphen'],
                'password_min_length' => 12, 'password_require_uppercase' => false, 'password_require_lowercase' => false, 'password_require_digit' => false, 'password_require_symbol' => false,
                'passkeys_enabled' => config('portal.passkeys_enabled') === true,
                'forgot_password_enabled' => $bool($authentication->forgot_password_enabled), 'reset_email_enabled' => $bool($authentication->reset_email_enabled),
            ],
            'admission' => ['registration_enabled' => $bool($authentication->registration_enabled), 'invitation_enabled' => $bool($authentication->invitation_enabled)],
            'operations' => [
                'analytics_enabled' => (config('operations.analytics_enabled') ?? $freshBootstrap) === true, 'analytics_retention_days' => 90,
                'activity_visibility_days' => 90, 'audit_visibility_days' => 365,
                'exports_enabled' => config('operations.exports_enabled', true) === true, 'export_expiry_hours' => 24,
            ],
        ];
        $versions = [
            ['domain' => 'application', 'version' => $revision($application->version), 'recovery_epoch' => 1, 'invitation_epoch' => 1, 'updated_at' => $application->updated_at],
            ['domain' => 'authentication', 'version' => $revision($authentication->version), 'recovery_epoch' => $revision($authentication->recovery_epoch), 'invitation_epoch' => $revision($authentication->invitation_epoch), 'updated_at' => $authentication->updated_at],
            ['domain' => 'operations', 'version' => 1, 'recovery_epoch' => 1, 'invitation_epoch' => 1, 'updated_at' => now()],
        ];
        Schema::create('settings', function (Blueprint $table): void {
            $table->id();
            $table->string('group');
            $table->string('name');
            $table->boolean('locked')->default(false);
            $table->json('payload');
            $table->timestamps();
            $table->unique(['group', 'name']);
        });
        Schema::create('portal_settings_revisions', function (Blueprint $table): void {
            $table->string('domain', 32)->primary();
            $table->unsignedBigInteger('version');
            $table->unsignedBigInteger('recovery_epoch');
            $table->unsignedBigInteger('invitation_epoch');
            $table->timestamp('updated_at');
        });
        Schema::create('portal_branding_media', function (Blueprint $table): void {
            $table->string('kind', 16)->primary();
            $table->uuid('revision');
            $table->longText('image');
        });
        Schema::create('portal_runtime_setting_changes', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_user_id');
            $table->string('domain', 32);
            $table->unsignedBigInteger('version');
            $table->json('previous_values');
            $table->json('values');
            $table->timestamp('created_at');
            $table->unique(['domain', 'version']);
        });
        $repo = SettingsRepositoryFactory::create();
        foreach ($groups as $group => $values) {
            foreach ($values as $name => $value) {
                $repo->createProperty($group, $name, $value);
            }
        }
        DB::table('portal_settings_revisions')->insert($versions);
        foreach (['logo', 'favicon', 'artwork'] as $kind) {
            $reference = $application->{$kind.'_revision'};
            $image = $application->{$kind.'_image'};
            if ($reference === null && $image === null) {
                continue;
            }
            if (! is_string($reference) || ! Str::isUuid($reference) || ! is_string($image) || base64_decode($image, true) === false) {
                throw new RuntimeException('Existing branding media cannot be migrated safely.');
            }
            DB::table('portal_branding_media')->insert(['kind' => $kind, 'revision' => $reference, 'image' => $image]);
        }
        // Verify full typed hydration before marking the migration complete.
        foreach ([ApplicationSettings::class, BrandingSettings::class, ProfileSettings::class, AuthenticationSettings::class, AdmissionSettings::class, OperationsSettings::class] as $class) {
            app(RuntimeSettings::class)->read($class);
        }
        foreach (['settings.operations.view', 'settings.operations.manage'] as $name) {
            DB::table(config('permission.table_names.permissions'))->insertOrIgnore(['name' => $name, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        app(RuntimeSettingsNavigationActivation::class)->apply();
        // Old app processes fail closed instead of writing a shadow authority.
        foreach ($legacy as $table) {
            Schema::rename($table, $table.'_legacy');
        }
    }

    public function down(): void
    {
        throw new RuntimeException('Runtime settings migration is forward-only. Restore the coherent pre-cutover backup or use reviewed forward recovery.');
    }
};
