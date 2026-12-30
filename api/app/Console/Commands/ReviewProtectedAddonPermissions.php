<?php

namespace App\Console\Commands;

use App\Access\AccessMutationLock;
use App\Access\AppAdminInvariant;
use App\Access\RuntimePermissionCatalog;
use App\Installation\InstallationProfile;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Realtime\AuthorizationInvalidation;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Throwable;

/** Explicit deployment authority only, never called from registration or bootstrap. */
final class ReviewProtectedAddonPermissions extends Command
{
    protected $signature = 'app:addons:review-protected-permissions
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
        foreach ([$role, $user, $version] as $id) {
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
            $changed = DB::transaction(function () use ($key, $role, $user, $version, $change, $requested): bool {
                AccessMutationLock::acquire();
                $allowed = RuntimePermissionCatalog::addonGlobal($key);
                abort_if(array_diff($requested, array_keys($allowed)) !== [], 409);
                $record = Role::query()->whereKey((int) $role)->where('guard_name', 'web')->lockForUpdate()->first();
                $target = User::query()->whereKey((int) $user)->lockForUpdate()->first();
                $definition = DB::table('app_role_definitions')->useWritePdo()->where('role_id', $role)->lockForUpdate()->first();
                abort_unless($record !== null && $target !== null && $definition !== null && $definition->system_kind === 'super_admin'
                    && $definition->archived_at === null && (string) $definition->version === $version
                    && (int) $definition->version < 9007199254740990 && (int) $definition->definition_version < 9007199254740990
                    && $target->isActive() && $target->hasVerifiedEmail() && $target->access_revision < 9007199254740990, 409);
                $members = DB::table('model_has_roles')->useWritePdo()->where('role_id', $role)->get(['model_type', 'model_id']);
                abort_unless($members->count() === 1 && $members->first()->model_type === User::class && (string) $members->first()->model_id === $user, 409);
                abort_unless(AppAdminInvariant::before()['protected'] === 1, 409);
                $before = AppAdminInvariant::before();
                $existing = $record->permissions()->pluck('name')->sort()->values()->all();
                $desired = $change === 'grant' ? array_values(array_unique([...$existing, ...$requested])) : array_values(array_diff($existing, $requested));
                sort($desired);
                // Do not reconcile unrelated legacy or historical grants here.
                // Validate only the named add-on's resulting dependency closure.
                foreach (array_intersect($desired, array_keys($allowed)) as $permission) {
                    abort_unless(array_diff($allowed[$permission]['requires'], $desired) === [], 422);
                }
                if ($existing === $desired) {
                    return false;
                }
                $record->syncPermissions($desired);
                abort_unless(DB::table('app_role_definitions')->where('role_id', $role)->where('version', (int) $version)->update(['version' => (int) $version + 1, 'definition_version' => (int) $definition->definition_version + 1]) === 1, 409);
                DB::table('users')->where('id', $user)->increment('access_revision');
                AppAdminInvariant::assertPreserved($before);
                abort_unless(AppAdminInvariant::before()['protected'] === 1, 409);
                DB::table('app_role_events')->insert([
                    'id' => (string) Str::uuid7(), 'actor_user_id' => null, 'actor_kind' => 'installer',
                    'role_id' => (int) $role, 'event' => 'system_role_addon_permissions_updated',
                    'previous' => json_encode(['permissions' => $existing], JSON_THROW_ON_ERROR),
                    'current' => json_encode(['permissions' => $desired, 'target_user_id' => $user, 'addon' => $key->value], JSON_THROW_ON_ERROR),
                    'version' => (int) $version + 1, 'created_at' => now(),
                ]);
                app(AuthorizationInvalidation::class)->accounts([(int) $user]);

                return true;
            });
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
