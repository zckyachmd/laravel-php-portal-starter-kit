<?php

namespace App\Services\Modules\Addons;

use App\Enums\Modules\AddonKey;
use Illuminate\Support\Facades\DB;
use LogicException;
use Spatie\Permission\PermissionRegistrar;

/** Separate from the legacy catalog consumed by installation/bootstrap and broad role grants. */
final class AddonPermissions
{
    public function __construct(private readonly AddonRuntimeRegistry $registry) {}

    /** @return list<string> */
    public function application(AddonKey $key): array
    {
        $adapter = $this->registry->require($key);
        $permissions = [
            $key->settingsPermission('view'), $key->settingsPermission('manage'),
            $key->settingsPermission('activate'), ...$adapter->applicationPermissions(),
        ];
        foreach ($permissions as $permission) {
            throw_unless(str_starts_with($permission, $key->value.'.') || str_starts_with($permission, 'settings.'.$key->value.'.') || str_starts_with($permission, 'teams.'.$key->value.'.'), LogicException::class);
        }

        return array_values(array_unique($permissions));
    }

    /** @return list<string> */
    public function team(AddonKey $key): array
    {
        $permissions = $this->registry->require($key)->teamPermissions();
        foreach ($permissions as $permission) {
            throw_unless(str_starts_with($permission, 'team.'.$key->value.'.'), LogicException::class);
        }

        return array_values(array_unique($permissions));
    }

    public function registered(AddonKey $key): bool
    {
        if ($this->registry->find($key) === null) {
            return false;
        }
        $permissions = $this->application($key);

        return DB::table(config('permission.table_names.permissions'))->useWritePdo()->where('guard_name', 'web')->whereIn('name', $permissions)->count() === count($permissions);
    }

    /** Invoke only from an explicitly reviewed registration migration or isolated synthetic tests. No grants. */
    public function register(AddonKey $key): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        foreach ($this->application($key) as $permission) {
            DB::table(config('permission.table_names.permissions'))->insertOrIgnore([
                'name' => $permission, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
}
