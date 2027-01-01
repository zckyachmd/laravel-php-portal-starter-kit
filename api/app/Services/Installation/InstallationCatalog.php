<?php

namespace App\Services\Installation;

use App\Enums\Modules\AddonKey;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppAdminInvariant;
use App\Services\Access\PermissionCatalog;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\NavigationSettings;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AdmissionSettings;
use App\Settings\AnnouncementSettings;
use App\Settings\ApplicationSettings;
use App\Settings\AuthenticationSettings;
use App\Settings\BrandingSettings;
use App\Settings\ChatSettings;
use App\Settings\OperationsSettings;
use App\Settings\ProfileSettings;
use Illuminate\Support\Facades\DB;
use LogicException;
use RuntimeException;
use Spatie\Permission\PermissionRegistrar;
use Throwable;

final class InstallationCatalog
{
    /** Never grant or remove permissions here. Only insert missing code-owned definitions. */
    public function syncCoreDefinitions(): int
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Catalog synchronization requires a transaction.');
        $missing = $this->missingCoreDefinitions();
        if ($missing === []) {
            return 0;
        }
        AccessMutationLock::acquire();
        $missing = $this->missingCoreDefinitions();
        $inserted = 0;
        foreach ($missing as $name) {
            $inserted += DB::table('permissions')->insertOrIgnore([
                'name' => $name, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        if ($inserted > 0) {
            app(PermissionRegistrar::class)->forgetCachedPermissions();
        }

        return $inserted;
    }

    public function verify(): void
    {
        $missing = $this->missingCoreDefinitions();
        if ($missing !== []) {
            throw new RuntimeException('Missing core permission definitions: '.implode(', ', $missing));
        }
        $settings = app(RuntimeSettings::class);
        foreach ([ApplicationSettings::class, BrandingSettings::class, ProfileSettings::class, AuthenticationSettings::class, AdmissionSettings::class, OperationsSettings::class, ChatSettings::class, AnnouncementSettings::class] as $class) {
            try {
                $settings->read($class);
            } catch (Throwable) {
                throw new RuntimeException('Missing or invalid runtime settings: '.$class::group());
            }
        }
        foreach (['application', 'authentication', 'operations', ChatSettings::group(), AnnouncementSettings::group(), 'announcements_content', 'navigation'] as $domain) {
            try {
                $settings->revision($domain);
            } catch (Throwable) {
                throw new RuntimeException('Missing or invalid runtime settings revision: '.$domain);
            }
        }
        foreach ([AddonKey::Chat, AddonKey::News] as $key) {
            $policy = $settings->read($key === AddonKey::Chat ? ChatSettings::class : AnnouncementSettings::class);
            if ($policy->enabled && ! app(AddonPermissions::class)->registered($key)) {
                throw new RuntimeException('Enabled add-on has incomplete registered permissions: '.$key->value);
            }
        }
        try {
            app(NavigationSettings::class)->current();
        } catch (Throwable) {
            throw new RuntimeException('Missing or invalid navigation catalog. Review the existing settings.');
        }
        $role = DB::table('roles as role')->useWritePdo()->whereNotNull('role.name_key')

            ->where('role.system_kind', 'super_admin')->whereNull('role.archived_at')
            ->where('role.guard_name', 'web')->value('role.id');
        if ($role === null || AppAdminInvariant::before()['protected'] < 1) {
            throw new RuntimeException('No eligible protected administrator. Review the installation manually.');
        }
        $required = ['admin.console.enter', 'roles.view', 'roles.manage', 'users.view', 'users.assign', 'users.manage'];
        $granted = DB::table('role_has_permissions as grant')->useWritePdo()->join('permissions as permission', 'permission.id', '=', 'grant.permission_id')
            ->where('grant.role_id', $role)->where('permission.guard_name', 'web')->pluck('permission.name')->all();
        if (array_diff($required, $granted) !== []) {
            throw new RuntimeException('Protected administrator core grants are incomplete. Review the existing role; no grants were changed.');
        }
    }

    /** @return list<string> */
    private function missingCoreDefinitions(): array
    {
        $expected = array_keys(PermissionCatalog::availableGlobal());
        $present = DB::table('permissions')->useWritePdo()->where('guard_name', 'web')->whereIn('name', $expected)->pluck('name')->all();
        $missing = array_values(array_diff($expected, $present));
        if ($missing !== [] && DB::table('permissions')->useWritePdo()->whereIn('name', $missing)->exists()) {
            throw new RuntimeException('Conflicting core permission guard. Review the existing catalog; no values were overwritten.');
        }

        return $missing;
    }
}
