<?php

namespace App\Queries\Admissions;

use App\Access\AppAdminInvariant;
use App\Access\RuntimePermissionCatalog;
use App\Auth\PortalSession;
use App\Teams\TeamAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class JoinCodeRegistryQuery
{
    /** The caller supplies the already authorized exact team scope. */
    public function filtered(Builder $scope, array $filters, array $policy): Builder
    {
        $query = $scope->join('team_roles as offered_role', function ($join): void {
            $join->on('offered_role.team_id', '=', 'portal_team_join_codes.team_id')->on('offered_role.id', '=', 'portal_team_join_codes.team_role_id');
        })->join('users as issuer', 'issuer.id', '=', 'portal_team_join_codes.issuer_user_id')->select('portal_team_join_codes.*', 'offered_role.name as role_name');
        $eligibleIssuer = $this->eligibleIssuerQuery();
        $state = "CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at <= ? THEN 'expired' WHEN used_count >= join_limit THEN 'exhausted' WHEN invalidated_at IS NOT NULL OR invitation_epoch <> ? OR ? = 0 OR offered_role.active = ? OR offered_role.definition_version <> role_definition_version OR issuer.access_revision <> issuer_revision OR issuer.deactivated_at IS NOT NULL OR issuer.email_verified_at IS NULL OR NOT EXISTS ({$eligibleIssuer->toSql()}) THEN 'invalidated' ELSE 'active' END";
        $bindings = [now(), $policy['invitation_epoch'], (int) $policy['invitation_enabled'], false, ...$eligibleIssuer->getBindings()];
        $query->selectRaw($state.' AS effective_state', $bindings);
        if (($filters['state'] ?? 'all') !== 'all') {
            $query->whereRaw('('.$state.') = ?', [...$bindings, $filters['state']]);
        }
        $search = trim($filters['search'] ?? '');
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(portal_team_join_codes.name) LIKE ? ESCAPE '!'", [$pattern])->orWhereRaw("LOWER(offered_role.name) LIKE ? ESCAPE '!'", [$pattern]));
        }
        $direction = ($filters['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        if (($filters['sort'] ?? 'expires') === 'name') {
            $query->orderByRaw('LOWER(portal_team_join_codes.name) '.$direction);
        } else {
            $query->orderBy('portal_team_join_codes.expires_at', $direction);
        }
        $query->orderBy('portal_team_join_codes.id');

        return $query;
    }

    /** The listing's provider-native status and the redemption gate use the same issuer eligibility and permission edges. */
    private function eligibleIssuerQuery(): Builder
    {
        $definitions = array_diff_key(RuntimePermissionCatalog::team(), ['team.join_codes.manage' => true]);
        $issuer = AppAdminInvariant::eligibleVerifiedAccounts()->selectRaw('1')->whereColumn('users.id', 'portal_team_join_codes.issuer_user_id');
        $issuer->whereNotExists(fn (Builder $q) => $q->selectRaw('1')->from('team_role_permissions as offered_permission')
            ->whereColumn('offered_permission.team_id', 'portal_team_join_codes.team_id')->whereColumn('offered_permission.team_role_id', 'portal_team_join_codes.team_role_id')->whereNotIn('offered_permission.permission_key', array_keys($definitions)));
        $issuer->where(function (Builder $query) use ($definitions): void {
            $query->where(function (Builder $global) use ($definitions): void {
                $global->where('portal_team_join_codes.issuer_workspace', false)->whereIn('users.id', AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, TeamAccess::VIEW, TeamAccess::JOIN_CODES])->select('users.id'));
                foreach ($definitions as $key => $definition) {
                    $global->where(fn (Builder $q) => $q->whereNotExists($this->offeredPermission($key))->orWhereIn('users.id', AppAdminInvariant::eligibleAccountsWithPermissions([$definition['delegate']])->select('users.id')));
                }
            })->orWhere(function (Builder $scoped) use ($definitions): void {
                $scoped->where('portal_team_join_codes.issuer_workspace', true)->whereExists($this->scopedIssuerPermission('team.join_codes.manage'));
                foreach (array_keys($definitions) as $key) {
                    if ($key !== 'team.members.view') {
                        $scoped->where(fn (Builder $q) => $q->whereNotExists($this->offeredPermission($key))->orWhereExists($this->scopedIssuerPermission($key)));
                    }
                }
            });
        });

        return $issuer;
    }

    private function offeredPermission(string $key): Builder
    {
        return DB::table('team_role_permissions as offered_permission')->selectRaw('1')
            ->whereColumn('offered_permission.team_id', 'portal_team_join_codes.team_id')->whereColumn('offered_permission.team_role_id', 'portal_team_join_codes.team_role_id')->where('offered_permission.permission_key', $key);
    }

    private function scopedIssuerPermission(string $key): Builder
    {
        return DB::table('team_memberships as issuer_membership')->selectRaw('1')
            ->join('team_role_assignments as issuer_assignment', function ($join): void {
                $join->on('issuer_assignment.team_id', '=', 'issuer_membership.team_id')->on('issuer_assignment.membership_id', '=', 'issuer_membership.id');
            })->join('team_roles as issuer_role', function ($join): void {
                $join->on('issuer_role.team_id', '=', 'issuer_assignment.team_id')->on('issuer_role.id', '=', 'issuer_assignment.team_role_id');
            })->join('team_role_permissions as issuer_permission', function ($join): void {
                $join->on('issuer_permission.team_id', '=', 'issuer_role.team_id')->on('issuer_permission.team_role_id', '=', 'issuer_role.id');
            })->whereColumn('issuer_membership.team_id', 'portal_team_join_codes.team_id')->whereColumn('issuer_membership.user_id', 'users.id')
            ->where('issuer_membership.active', true)->where('issuer_membership.team_admin', true)->where('issuer_role.active', true)->where('issuer_permission.permission_key', $key);
    }
}
