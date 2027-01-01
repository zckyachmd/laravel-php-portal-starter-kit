<?php

namespace App\Services\Modules\Addons;

use App\Enums\Modules\AddonKey;
use App\Services\Access\AccessMutationLock;
use App\Services\Installation\InstallationProfile;
use App\Services\Installation\MigrationHistory;
use App\Services\Notifications\Push\PushConfiguration;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Initialize defaults only before the first account exists; never an upgrade or policy-change path. */
final class FreshAddonDefaults
{
    public function __construct(private readonly InstallationProfile $profile, private readonly AddonRuntimeRegistry $registry, private readonly AddonPermissions $permissions, private readonly RuntimeSettings $settings) {}

    /** @return 'enabled'|'disabled'|'already_initialized'|'unavailable' */
    public function initialize(AddonKey $key, bool $desiredEnabled = true): string
    {
        return DB::transaction(function () use ($key, $desiredEnabled): string {
            AccessMutationLock::acquire();
            $this->profile->verify();
            app(MigrationHistory::class)->assertPristine(app(Migrator::class));
            if (DB::table('users')->useWritePdo()->exists()) {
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
            $registered = $this->permissions->registered($key);
            if ($enabled && ! $registered) {
                throw new RuntimeException('An inconsistent existing module policy cannot be initialized.');
            }
            // Registration itself marks an initialized baseline, even when the initial choice was OFF.
            // A retry (including a changed bootstrap environment) must preserve that choice.
            if ($registered) {
                return 'already_initialized';
            }
            $existing = DB::table(config('permission.table_names.permissions'))->useWritePdo()
                ->whereIn('name', $this->permissions->application($key))->exists();
            if ($existing || ! $adapter->deploymentAvailable()) {
                // Partial/conflicting registration needs separate reviewed recovery, not a default override.
                return 'unavailable';
            }
            $this->permissions->register($key); // Definitions only, not role or account grants.
            throw_unless($this->permissions->registered($key), RuntimeException::class, 'Add-on permission registration was incomplete.');
            if (! $desiredEnabled) {
                return 'disabled';
            }
            // This is the pristine initial baseline, before an actor exists. Subsequent changes
            // always require the separate reviewed, audited, versioned AddonPolicy authority.
            // Fresh transport capability only; explicit account/device consent still applies.
            $values = ['enabled' => true] + match ($key) {
                AddonKey::Chat => ['push_allowed' => true],
                AddonKey::News => app(PushConfiguration::class)->credentials() !== null ? ['push_enabled' => true] : [],
            };
            $this->settings->save($policy, $values);

            return 'enabled';
        });
    }
}
