<?php

namespace App\Modules\Addons;

use App\Access\AccessMutationLock;
use App\Installation\InstallationProfile;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Initialize defaults only before the first account exists; never an upgrade or policy-change path. */
final class FreshAddonDefaults
{
    public function __construct(private readonly InstallationProfile $profile, private readonly AddonRuntimeRegistry $registry, private readonly AddonPermissions $permissions, private readonly RuntimeSettings $settings) {}

    /** @return 'enabled'|'already_initialized'|'unavailable' */
    public function initialize(AddonKey $key): string
    {
        return DB::transaction(function () use ($key): string {
            AccessMutationLock::acquire();
            $this->profile->verify();
            $names = ['0001_01_01_000000_create_users_table', '2026_12_30_000043_create_chat_settings_foundation', '2026_12_30_000044_create_news_foundation'];
            $batches = DB::table('migrations')->useWritePdo()->whereIn('migration', $names)->pluck('batch');
            if ($batches->count() !== count($names) || $batches->map(fn ($batch): int => (int) $batch)->unique()->all() !== [1] || DB::table('users')->useWritePdo()->exists()) {
                throw new RuntimeException('Fresh-install defaults cannot run on an existing or upgraded installation.');
            }
            $adapter = $this->registry->require($key);
            $policy = $this->settings->read($adapter->settingsClass());
            $revision = $this->settings->revision($key->value, true);
            if ($revision !== ['version' => 1, 'recovery_epoch' => 1, 'invitation_epoch' => 1]) {
                throw new RuntimeException('An existing module choice must be preserved.');
            }
            $enabled = $policy->toArray()['enabled'] ?? null;
            if (! is_bool($enabled)) {
                throw new RuntimeException('Invalid add-on policy.');
            }
            $ids = DB::table(config('permission.table_names.permissions'))->useWritePdo()->where('guard_name', 'web')->whereIn('name', $this->permissions->application($key))->select('id');
            foreach (['role_has_permissions', 'model_has_permissions'] as $pivot) {
                if (DB::table(config('permission.table_names.'.$pivot))->useWritePdo()->whereIn('permission_id', clone $ids)->exists()) {
                    throw new RuntimeException('Fresh defaults cannot modify an existing add-on grant.');
                }
            }
            if ($enabled && ! $this->permissions->registered($key)) {
                throw new RuntimeException('An inconsistent existing module policy cannot be initialized.');
            }
            // A desired default never bypasses the actual key/schema/route readiness gate.
            if (! $adapter->deploymentAvailable()) {
                return 'unavailable';
            }
            if ($enabled) {
                return 'already_initialized';
            }
            $this->permissions->register($key); // Definitions only, not role or account grants.
            // This is the pristine initial baseline, before an actor exists. Subsequent changes
            // always require the separate reviewed, audited, versioned AddonPolicy authority.
            $this->settings->save($policy, ['enabled' => true]);

            return 'enabled';
        });
    }
}
