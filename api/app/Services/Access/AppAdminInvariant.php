<?php

namespace App\Services\Access;

use App\Models\User;
use App\Services\Auth\PortalSession;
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
                ->join('roles as role', 'role.id', '=', 'membership.role_id')
                ->whereColumn('membership.model_id', 'users.id')->where('membership.model_type', User::class)
                ->whereNotNull('role.name_key')->where('role.system_kind', 'super_admin')->whereNull('role.archived_at');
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

    /** @param list<string> $candidateIds
     * @return list<string>
     */
    public static function entryUserIds(array $candidateIds): array
    {
        return self::eligibleConsoleAccounts()->whereIn('users.id', $candidateIds)->pluck('users.id')->map(fn ($id): string => (string) $id)->values()->all();
    }

    /** @param array{console:int,administrators:int,protected:int} $before */
    public static function assertPreserved(array $before): void
    {
        $after = self::before();
        foreach ($before as $kind => $count) {
            abort_if($count > 0 && $after[$kind] === 0, 409, 'The last eligible administrator cannot be removed.');
        }
    }

    /** @return list<string> */
    public static function eligibleConsolePermissions(User $actor): array
    {
        $query = self::eligibleConsoleAccounts()->where('users.id', $actor->getKey())
            ->crossJoin('permissions as candidate')->where('candidate.guard_name', 'web');
        self::requires($query, null);

        return $query->pluck('candidate.name')->all();
    }

    private static function requires(Builder $query, ?string $permission): void
    {
        $query->where(function (Builder $query) use ($permission): void {
            $query->whereExists(function (Builder $q) use ($permission): void {
                $q->selectRaw('1')->from('model_has_permissions as direct')
                    ->join('permissions as permission', 'permission.id', '=', 'direct.permission_id')
                    ->whereColumn('direct.model_id', 'users.id')->where('direct.model_type', User::class)
                    ->where('permission.guard_name', 'web');
                self::matchPermission($q, $permission);
            })->orWhereExists(function (Builder $q) use ($permission): void {
                $q->selectRaw('1')->from('model_has_roles as assigned')
                    ->join('roles as role', 'role.id', '=', 'assigned.role_id')
                    ->join('role_has_permissions as grant', 'grant.role_id', '=', 'role.id')
                    ->join('permissions as permission', 'permission.id', '=', 'grant.permission_id')
                    ->whereColumn('assigned.model_id', 'users.id')->where('assigned.model_type', User::class)
                    ->where('role.guard_name', 'web')->where('permission.guard_name', 'web')
                    ->whereNull('role.archived_at');
                self::matchPermission($q, $permission);
            });
        });
    }

    private static function matchPermission(Builder $query, ?string $permission): void
    {
        if ($permission === null) {
            $query->whereColumn('permission.id', 'candidate.id');
        } else {
            $query->where('permission.name', $permission);
        }
    }
}
