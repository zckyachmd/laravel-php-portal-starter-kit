<?php

namespace App\Services\Access;

use App\Models\User;
use App\Services\Audit\AdministrationActivity;
use App\Services\Realtime\AuthorizationInvalidation;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\Permission\Models\Role;

final class ProtectedAdministrator
{
    public function designate(string $roleId, string $userId): bool
    {
        AccessMutationLock::acquire();
        $role = Role::query()->whereKey((int) $roleId)->where('guard_name', 'web')->lockForUpdate()->first();
        $user = User::query()->whereKey($userId)->lockForUpdate()->first();
        $definition = DB::table('roles')->whereNotNull('name_key')->where('id', (int) $roleId)->lockForUpdate()->first();
        if ($role === null || $user === null || $definition === null || $definition->archived_at !== null || $user->deactivated_at !== null || ! $user->hasVerifiedEmail()) {
            throw new RuntimeException('The exact account and role are not eligible.');
        }
        $members = DB::table('model_has_roles')->where('role_id', (int) $roleId)->get(['model_type', 'model_id']);
        if ($members->count() !== 1 || $members->first()->model_type !== User::class || (string) $members->first()->model_id !== $userId) {
            throw new RuntimeException('The specified role must already belong only to the specified account.');
        }
        $other = DB::table('roles')->whereNotNull('name_key')->whereNotNull('system_kind')->where('id', '<>', (int) $roleId)->exists();
        if ($other || ($definition->system_kind !== null && $definition->system_kind !== 'super_admin')) {
            throw new RuntimeException('An incompatible protected-role designation already exists.');
        }
        $desired = array_keys(PermissionCatalog::availableGlobal());
        $existing = $role->permissions()->pluck('name')->sort()->values()->all();
        // Retired permissions are historical only; preserve existing pivots without adding any.
        $desired = [...$desired, ...array_intersect($existing, PermissionCatalog::RETIRED_GLOBAL)];
        sort($desired);
        if (array_diff($existing, $desired) !== []) {
            throw new RuntimeException('Existing unrecognized or unavailable grants require reviewed reconciliation first.');
        }
        if ($definition->system_kind === 'super_admin' && $existing === $desired) {
            return false;
        }
        $before = AppAdminInvariant::before();
        $version = (int) $definition->version;
        if ($version >= 9007199254740990 || (int) $definition->definition_version >= 9007199254740990) {
            throw new RuntimeException('The role revision is unavailable.');
        }
        $role->givePermissionTo(array_values(array_diff($desired, $existing)));
        DB::table('roles')->whereNotNull('name_key')->where('id', (int) $roleId)->where('version', $version)->update(['system_kind' => 'super_admin', 'version' => $version + 1, 'definition_version' => (int) $definition->definition_version + 1]);
        DB::table('users')->where('id', $userId)->increment('access_revision');
        app(AuthorizationInvalidation::class)->accounts([$userId]);
        AppAdminInvariant::assertPreserved($before);
        if (AppAdminInvariant::before()['protected'] < 1) {
            throw new RuntimeException('The protected administrator would not be eligible.');
        }
        app(AdministrationActivity::class)->role(null, (int) $roleId,
            $definition->system_kind === null ? 'system_role_designated' : 'system_role_reconciled',
            ['permissions' => $existing], ['permissions' => $desired, 'target_user_id' => $userId], $version + 1);

        return true;
    }
}
