<?php

namespace App\Console\Commands;

use App\Enums\Modules\AddonKey;
use App\Services\Access\ProtectedAddonAdministratorPermissions;
use App\Services\Access\RuntimePermissionCatalog;
use App\Services\Installation\InstallationProfile;
use App\Support\CanonicalUserId;
use Illuminate\Console\Command;
use RuntimeException;
use Throwable;

/** Explicit deployment authority only; fresh installation reuses the audited mutation service, not this command. */
final class ReviewProtectedAddonPermissions extends Command
{
    protected $signature = 'addons:review-protected-permissions
        {addon : Exact registered add-on}
        {role : Exact protected role ID}
        {user : Exact single assigned eligible account ID}
        {version : Expected role version}
        {change : grant or revoke}
        {permission* : Exact named permission keys, no wildcard}';

    protected $description = 'Review exact optional grants on one already-designated protected role; does not activate an add-on.';

    public function handle(): int
    {
        $key = AddonKey::tryFrom((string) $this->argument('addon'));
        $role = (string) $this->argument('role');
        $user = (string) $this->argument('user');
        $version = (string) $this->argument('version');
        $change = (string) $this->argument('change');
        $requested = $this->permissionKeys($this->argument('permission'));
        if ($requested === null) {
            $this->error('Exact individual permission keys are required.');

            return self::FAILURE;
        }
        if (! CanonicalUserId::valid($user)) {
            $this->error('An exact account UUIDv7 is required.');

            return self::FAILURE;
        }
        foreach ([$role, $version] as $id) {
            if (preg_match('/\A[1-9][0-9]{0,18}\z/D', $id) !== 1 || (string) (int) $id !== $id) {
                $this->error('Exact role, account and role revision are required.');

                return self::FAILURE;
            }
        }
        if ($key === null || ! in_array($change, ['grant', 'revoke'], true) || $requested === [] || count(array_unique($requested)) !== count($requested)) {
            $this->error('Specify one add-on, operation and distinct exact permissions.');

            return self::FAILURE;
        }
        try {
            app(InstallationProfile::class)->verify();
            $catalog = RuntimePermissionCatalog::addonGlobal($key);
            if (array_diff($requested, array_keys($catalog)) !== []) {
                throw new RuntimeException('Requested permissions are not registered.');
            }
            // Exact names and expiry-free review are displayed before interactive deployment authorization.
            foreach ($requested as $permission) {
                $this->line($permission);
            }
            if (! $this->input->isInteractive() || ! $this->confirm("Apply only the listed {$change} changes to protected role {$role}, account {$user}, revision {$version}? This does not enable the add-on.")) {
                $this->warn('No access changes were made.');

                return self::FAILURE;
            }
            $changed = app(ProtectedAddonAdministratorPermissions::class)->apply($key, $role, $user, $version, $change, $requested);
        } catch (Throwable) {
            $this->error('Protected add-on permissions were not changed. Review registration, exact role revision and dependency closure.');

            return self::FAILURE;
        }
        $this->info($changed ? 'The reviewed permissions were updated. Activation unchanged.' : 'No permission changes were needed.');

        return self::SUCCESS;
    }

    /** Validate even programmatic console input before relying on the CLI argument shape.
     * @return list<string>|null
     */
    private function permissionKeys(mixed $value): ?array
    {
        if (! is_array($value)) {
            return null;
        }
        $keys = [];
        foreach ($value as $item) {
            if (! is_string($item)) {
                return null;
            }
            $keys[] = $item;
        }

        return $keys;
    }
}
