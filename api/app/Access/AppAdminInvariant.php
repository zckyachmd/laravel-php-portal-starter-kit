<?php

namespace App\Access;

use App\Auth\PortalSession;
use App\Models\User;
use App\Services\Settings\PasskeyPolicy;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class AppAdminInvariant
{
    /** @return array{console:int,administrators:int,protected:int}
     * @phpstan-impure Reads current database state; never memoize across access mutations.
     */
    public static function before(): array
    {
        $console = self::eligibleConsoleAccounts();
        $admins = clone $console;
        foreach (['roles.view', 'roles.manage', 'users.view', 'users.assign', 'users.manage'] as $permission) {
            self::requires($admins, $permission);
        }
        $protected = clone $admins;
        $protected->whereExists(function (Builder $query): void {
            $query->selectRaw('1')->from('model_has_roles as membership')
                ->join('app_role_definitions as definition', 'definition.role_id', '=', 'membership.role_id')
                ->whereColumn('membership.model_id', 'users.id')->where('membership.model_type', User::class)
                ->where('definition.system_kind', 'super_admin')->whereNull('definition.archived_at');
        });

        return ['console' => $console->count(), 'administrators' => $admins->count(), 'protected' => $protected->count()];
    }

    public static function eligibleVerifiedAccounts(): Builder
    {
        return DB::table('users')->useWritePdo()
            ->whereNull('deactivated_at')->whereNotNull('email_verified_at')
            ->where(function (Builder $query): void {
                $query->where(fn (Builder $q) => $q->whereNotNull('users.password')->where('users.password', '<>', ''));
                if (app(PasskeyPolicy::class)->available()) {
                    $query->orWhereExists(fn (Builder $q) => $q->selectRaw('1')->from('passkeys')->whereColumn('passkeys.user_id', 'users.id'));
                }
            });
    }

    /** @param list<string> $permissions */
    public static function eligibleAccountsWithPermissions(array $permissions): Builder
    {
        $query = self::eligibleVerifiedAccounts();
        foreach ($permissions as $permission) {
            self::requires($query, $permission);
        }

        return $query;
    }

    public static function eligibleConsoleAccounts(): Builder
    {
        $console = self::eligibleVerifiedAccounts();
        self::requires($console, PortalSession::ENTRY_PERMISSION);

        return $console;
    }

    /** @param list<int> $candidateIds
     * @return list<int>
     */
    public static function entryUserIds(array $candidateIds): array
    {
        return self::eligibleConsoleAccounts()->whereIn('users.id', $candidateIds)->pluck('users.id')->map(fn ($id): int => (int) $id)->values()->all();
    }

    /** @param array{console:int,administrators:int,protected:int} $before */
    public static function assertPreserved(array $before): void
    {
        $after = self::before();
        foreach ($before as $kind => $count) {
            abort_if($count > 0 && $after[$kind] === 0, 409, 'The last eligible administrator cannot be removed.');
        }
    }

    private static function requires(Builder $query, string $permission): void
    {
        $query->where(function (Builder $query) use ($permission): void {
            $query->whereExists(function (Builder $q) use ($permission): void {
                $q->selectRaw('1')->from('model_has_permissions as direct')
                    ->join('permissions as permission', 'permission.id', '=', 'direct.permission_id')
                    ->whereColumn('direct.model_id', 'users.id')->where('direct.model_type', User::class)
                    ->where('permission.guard_name', 'web')->where('permission.name', $permission);
            })->orWhereExists(function (Builder $q) use ($permission): void {
                $q->selectRaw('1')->from('model_has_roles as assigned')
                    ->join('roles as role', 'role.id', '=', 'assigned.role_id')
                    ->join('role_has_permissions as grant', 'grant.role_id', '=', 'role.id')
                    ->join('permissions as permission', 'permission.id', '=', 'grant.permission_id')
                    ->leftJoin('app_role_definitions as definition', 'definition.role_id', '=', 'role.id')
                    ->whereColumn('assigned.model_id', 'users.id')->where('assigned.model_type', User::class)
                    ->where('role.guard_name', 'web')->where('permission.guard_name', 'web')
                    ->whereNull('definition.archived_at')->where('permission.name', $permission);
            });
        });
    }
}
