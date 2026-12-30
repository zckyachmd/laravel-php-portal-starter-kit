<?php

namespace App\Console\Commands;

use App\Access\AccessMutationLock;
use App\Access\AppAdminInvariant;
use App\Access\PermissionCatalog;
use App\Models\User;
use App\Realtime\AuthorizationInvalidation;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Spatie\Permission\Models\Role;

final class BootstrapSuperAdminRole extends Command
{
    protected $signature = 'app:roles:bootstrap-super-admin {role : Exact existing web role ID} {user : Exact eligible assigned user ID}';

    protected $description = 'Explicitly designate or reconcile the existing single-member protected application administrator role.';

    public function handle(): int
    {
        $roleId = (string) $this->argument('role');
        $userId = (string) $this->argument('user');
        foreach ([$roleId, $userId] as $id) {
            if (preg_match('/\A[1-9][0-9]{0,18}\z/', $id) !== 1 || (string) (int) $id !== $id) {
                $this->error('Exact numeric role and user identifiers are required.');

                return self::FAILURE;
            }
        }
        if (! $this->input->isInteractive() || ! $this->confirm('Designate or reconcile ONLY the specified existing verified account and its single-member web role with the code-owned administrator capabilities?')) {
            $this->warn('No access changes were made.');

            return self::FAILURE;
        }

        try {
            $changed = DB::transaction(function () use ($roleId, $userId): bool {
                AccessMutationLock::acquire();
                $role = Role::query()->whereKey((int) $roleId)->where('guard_name', 'web')->lockForUpdate()->first();
                $user = User::query()->whereKey((int) $userId)->lockForUpdate()->first();
                $definition = DB::table('app_role_definitions')->where('role_id', (int) $roleId)->lockForUpdate()->first();
                if ($role === null || $user === null || $definition === null || $definition->archived_at !== null || $user->deactivated_at !== null || ! $user->hasVerifiedEmail()) {
                    throw new RuntimeException('The exact account and role are not eligible.');
                }
                $members = DB::table('model_has_roles')->where('role_id', (int) $roleId)->get(['model_type', 'model_id']);
                if ($members->count() !== 1 || $members->first()->model_type !== User::class || (string) $members->first()->model_id !== $userId) {
                    throw new RuntimeException('The specified role must already belong only to the specified account.');
                }
                $other = DB::table('app_role_definitions')->whereNotNull('system_kind')->where('role_id', '<>', (int) $roleId)->exists();
                if ($other || ($definition->system_kind !== null && $definition->system_kind !== 'super_admin')) {
                    throw new RuntimeException('An incompatible protected-role designation already exists.');
                }
                $desired = array_keys(PermissionCatalog::availableGlobal());
                sort($desired);
                $existing = $role->permissions()->pluck('name')->sort()->values()->all();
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
                $role->syncPermissions($desired);
                DB::table('app_role_definitions')->where('role_id', (int) $roleId)->where('version', $version)->update(['system_kind' => 'super_admin', 'version' => $version + 1, 'definition_version' => (int) $definition->definition_version + 1]);
                DB::table('users')->where('id', (int) $userId)->increment('access_revision');
                app(AuthorizationInvalidation::class)->accounts([(int) $userId]);
                AppAdminInvariant::assertPreserved($before);
                if (AppAdminInvariant::before()['protected'] < 1) {
                    throw new RuntimeException('The protected administrator would not be eligible.');
                }
                DB::table('app_role_events')->insert([
                    'id' => (string) Str::uuid7(), 'actor_user_id' => null, 'actor_kind' => 'installer', 'role_id' => (int) $roleId,
                    'event' => $definition->system_kind === null ? 'system_role_designated' : 'system_role_reconciled',
                    'previous' => json_encode(['system_kind' => $definition->system_kind, 'permissions' => $existing], JSON_THROW_ON_ERROR),
                    'current' => json_encode(['system_kind' => 'super_admin', 'permissions' => $desired, 'target_user_id' => $userId], JSON_THROW_ON_ERROR),
                    'version' => $version + 1, 'created_at' => now(),
                ]);

                return true;
            });
        } catch (RuntimeException $error) {
            $this->error('Protected role designation was not applied. Review the exact account, role, and installation policy.');

            return self::FAILURE;
        }
        $this->info($changed ? 'The exact protected role was reconciled.' : 'The exact protected role was already current.');

        return self::SUCCESS;
    }
}
