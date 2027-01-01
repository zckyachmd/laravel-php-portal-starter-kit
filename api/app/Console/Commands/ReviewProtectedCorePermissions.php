<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\PermissionCatalog;
use App\Services\Audit\AdministrationActivity;
use App\Services\Installation\InstallationProfile;
use App\Services\Mail\MailDeliveryPermissionCatalog;
use App\Services\Realtime\AuthorizationInvalidation;
use App\Support\CanonicalUserId;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Throwable;

/** Deployment authority only; never called automatically during installation or reconciliation. */
final class ReviewProtectedCorePermissions extends Command
{
    protected $signature = 'roles:review-protected-core-permissions
        {role : Exact protected role ID}
        {user : Exact single assigned eligible account ID}
        {version : Expected role version}
        {permission* : Exact individual permission keys, no wildcard}
        {--mail-delivery : Review only explicitly named registered Email Delivery permissions}';

    protected $description = 'Review additive grants of exact registered core permissions on an already-designated protected role.';

    public function handle(): int
    {
        $role = (string) $this->argument('role');
        $user = (string) $this->argument('user');
        $version = (string) $this->argument('version');
        $requested = $this->permissionKeys($this->argument('permission'));
        $mailDelivery = (bool) $this->option('mail-delivery');
        $group = $mailDelivery ? 'Email Delivery' : 'core';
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
        if ($requested === null || $requested === [] || count(array_unique($requested)) !== count($requested)) {
            $this->error("Specify distinct exact {$group} permissions.");

            return self::FAILURE;
        }

        try {
            app(InstallationProfile::class)->verify();
            $this->catalog($requested, $mailDelivery);
            foreach ($requested as $permission) {
                $this->line($permission);
            }
            if (! $this->input->isInteractive() || ! $this->confirm("Grant only the listed {$group} permissions to protected role {$role}, account {$user}, revision {$version}? Existing grants will be preserved.")) {
                $this->warn('No access changes were made.');

                return self::FAILURE;
            }
            $changed = DB::transaction(function () use ($role, $user, $version, $requested, $mailDelivery): bool {
                AccessMutationLock::acquire();
                app(InstallationProfile::class)->verify();
                $catalog = $this->catalog($requested, $mailDelivery);
                $record = Role::query()->whereKey((int) $role)->where('guard_name', 'web')->lockForUpdate()->first();
                $target = User::query()->whereKey($user)->lockForUpdate()->first();
                $definition = DB::table('roles')->whereNotNull('name_key')->useWritePdo()->where('id', $role)->lockForUpdate()->first();
                abort_unless($record !== null && $target !== null && $definition !== null && $definition->system_kind === 'super_admin'
                    && $definition->archived_at === null && (string) $definition->version === $version
                    && (int) $definition->version < 9007199254740990 && (int) $definition->definition_version < 9007199254740990
                    && $target->isActive() && $target->hasVerifiedEmail() && $target->access_revision < 9007199254740990, 409);
                $members = DB::table('model_has_roles')->useWritePdo()->where('role_id', $role)->get(['model_type', 'model_id']);
                abort_unless($members->count() === 1 && $members->first()->model_type === User::class && (string) $members->first()->model_id === $user, 409);
                abort_unless(DB::table('roles')->whereNotNull('name_key')->where('system_kind', 'super_admin')->count() === 1, 409);
                $before = AppAdminInvariant::before();
                abort_unless($before['protected'] === 1, 409);

                $existing = $record->permissions()->pluck('name')->sort()->values()->all();
                $existingWeb = $record->permissions()->where('guard_name', 'web')->pluck('name')->all();
                $added = array_values(array_diff($requested, $existingWeb));
                $this->assertClosure($requested, [...$existingWeb, ...$requested], $catalog);
                if ($added === []) {
                    return false;
                }

                // Attach only the reviewed missing definitions. Never reconcile or detach any grant.
                $record->givePermissionTo($added);
                $desired = $record->permissions()->pluck('name')->sort()->values()->all();
                $expected = [...$existing, ...$added];
                sort($expected);
                abort_unless($desired === $expected, 409);
                $revision = (int) $definition->definition_version;
                abort_unless(DB::table('roles')->whereNotNull('name_key')->where('id', $role)->where('version', (int) $version)
                    ->where('definition_version', $revision)->update(['version' => (int) $version + 1, 'definition_version' => $revision + 1]) === 1, 409);
                abort_unless(DB::table('users')->where('id', $user)->where('access_revision', $target->access_revision)->increment('access_revision') === 1, 409);
                AppAdminInvariant::assertPreserved($before);
                abort_unless(AppAdminInvariant::before()['protected'] === 1, 409);
                app(AdministrationActivity::class)->role(null, (int) $role, $mailDelivery ? 'system_role_mail_permissions_granted' : 'system_role_core_permissions_granted',
                    ['permissions' => $existing], ['permissions' => $desired, 'target_user_id' => $user], (int) $version + 1);
                app(AuthorizationInvalidation::class)->accounts([$user]);

                return true;
            });
        } catch (Throwable) {
            $this->error("Protected {$group} permissions were not changed. Review registered definitions, exact role revision and dependency closure.");

            return self::FAILURE;
        }
        $this->info($changed ? "The reviewed {$group} permissions were granted. Existing grants preserved." : 'No permission changes were needed.');

        return self::SUCCESS;
    }

    /**
     * @param  list<string>  $requested
     * @return array<string, array{label_en:string,label_id:string,group:string,requires:list<string>}>
     */
    private function catalog(array $requested, bool $mailDelivery): array
    {
        $catalog = $mailDelivery ? MailDeliveryPermissionCatalog::registered() : PermissionCatalog::availableGlobal();
        if (array_diff($requested, array_keys($catalog)) !== [] || Permission::query()->where('guard_name', 'web')->whereIn('name', $requested)->count() !== count($requested)) {
            throw new RuntimeException('Requested permissions are not registered core definitions.');
        }

        return $catalog;
    }

    /**
     * @param  list<string>  $requested
     * @param  list<string>  $granted
     * @param  array<string,array{requires:list<string>,...}>  $catalog
     */
    private function assertClosure(array $requested, array $granted, array $catalog): void
    {
        $visited = [];
        $pending = $requested;
        while ($pending !== []) {
            $key = array_pop($pending);
            if (isset($visited[$key])) {
                continue;
            }
            if (! in_array($key, $granted, true) || ! isset($catalog[$key])) {
                throw new RuntimeException('Explicitly select all missing required core dependencies.');
            }
            $visited[$key] = true;
            foreach ($catalog[$key]['requires'] as $dependency) {
                $pending[] = $dependency;
            }
        }
    }

    /** @return list<string>|null */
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
