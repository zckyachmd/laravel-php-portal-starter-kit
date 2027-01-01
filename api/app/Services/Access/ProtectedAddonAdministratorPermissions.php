<?php

namespace App\Services\Access;

use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Audit\AdministrationActivity;
use App\Services\Realtime\AuthorizationInvalidation;
use App\Support\CanonicalUserId;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

final class ProtectedAddonAdministratorPermissions
{
    /** Exact reviewed operator change or initial fresh-install grant.
     *
     * @param  list<string>  $requested
     */
    public function apply(AddonKey $key, string $role, string $user, string $version, string $change, array $requested): bool
    {
        abort_unless(CanonicalUserId::valid($user), 422);
        foreach ([$role, $version] as $id) {
            abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/D', $id) === 1 && (string) (int) $id === $id, 422);
        }
        abort_unless(in_array($change, ['grant', 'revoke'], true) && $requested !== [] && count(array_unique($requested)) === count($requested), 422);

        return DB::transaction(function () use ($key, $role, $user, $version, $change, $requested): bool {
            AccessMutationLock::acquire();
            $allowed = RuntimePermissionCatalog::addonGlobal($key);
            abort_if(array_diff($requested, array_keys($allowed)) !== [], 409);
            $record = Role::query()->whereKey((int) $role)->where('guard_name', 'web')->lockForUpdate()->first();
            $target = User::query()->whereKey($user)->lockForUpdate()->first();
            $definition = DB::table('roles')->whereNotNull('name_key')->useWritePdo()->where('id', $role)->lockForUpdate()->first();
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
            abort_unless(DB::table('roles')->whereNotNull('name_key')->where('id', $role)->where('version', (int) $version)->update(['version' => (int) $version + 1, 'definition_version' => (int) $definition->definition_version + 1]) === 1, 409);
            DB::table('users')->where('id', $user)->increment('access_revision');
            AppAdminInvariant::assertPreserved($before);
            abort_unless(AppAdminInvariant::before()['protected'] === 1, 409);
            app(AdministrationActivity::class)->role(null, (int) $role, 'system_role_addon_permissions_updated',
                ['permissions' => $existing], ['permissions' => $desired, 'target_user_id' => $user], (int) $version + 1);
            app(AuthorizationInvalidation::class)->accounts([$user]);

            return true;
        });
    }
}
