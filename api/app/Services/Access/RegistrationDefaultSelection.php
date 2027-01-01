<?php

namespace App\Services\Access;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Settings\AccessSettings;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/**
 * Canonical installed-mode registration selection, rechecked at policy read and grant.
 *
 * @phpstan-type RoleSnapshot array{id:string,name:string,definition_version:int,permissions:list<string>}
 */
final class RegistrationDefaultSelection
{
    public const TEAM_PERMISSIONS = ['team.members.view'];

    public function __construct(
        private readonly InstallationProfile $installation,
        private readonly PortalSession $portal,
        private readonly TeamAccess $teams,
        private readonly TeamMembershipService $memberships,
        private readonly AppRoleDirectory $roles,
    ) {}

    public function viewer(Request $request): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        abort_unless(in_array(AccessSettings::VIEW, $this->portal->grantedCapabilities($actor), true), 403);

        return $actor;
    }

    public function mode(): bool
    {
        return $this->installation->verifyMarker() === TeamsMode::TeamWorkspace;
    }

    public function policy(bool $lock = false): stdClass
    {
        $query = DB::table('registration_access_defaults')->useWritePdo()->where('id', 1);
        $row = ($lock ? $query->lockForUpdate() : $query)->first(['enabled', 'generation', 'issuer_user_id', 'issuer_revision', 'team_id', 'team_lifecycle_revision', 'role_snapshot', 'updated_at']);
        abort_unless($row !== null && (int) $row->generation >= 1 && (int) $row->generation <= RuntimeSettings::MAX_VERSION, 503, 'Default access policy unavailable.');

        return $row;
    }

    public function canManage(User $actor): bool
    {
        $capabilities = $this->portal->grantedCapabilities($actor);
        $required = [PortalSession::ENTRY_PERMISSION, AccessSettings::VIEW, AccessSettings::MANAGE, ...($this->mode() ? [TeamAccess::VIEW, TeamAccess::MEMBERS] : ['users.view', 'users.assign'])];

        return $actor->isActive() && $actor->hasVerifiedEmail() && array_diff($required, $capabilities) === [];
    }

    /** @return list<RoleSnapshot> */
    public function decodeSnapshot(stdClass $row): array
    {
        $data = json_decode((string) $row->role_snapshot, true);
        abort_unless(is_array($data) && array_is_list($data) && count($data) <= 10, 503, 'Default access policy unavailable.');
        foreach ($data as $role) {
            abort_unless(is_array($role) && is_string($role['id'] ?? null) && is_string($role['name'] ?? null)
                && is_int($role['definition_version'] ?? null) && $role['definition_version'] >= 1
                && is_array($role['permissions'] ?? null) && array_is_list($role['permissions'])
                && array_all($role['permissions'], fn ($permission): bool => is_string($permission)), 503, 'Default access policy unavailable.');
        }

        return $data;
    }

    /** @param list<string> $ids @return list<RoleSnapshot> */
    public function snapshot(User $issuer, ?Team $team, array $ids): array
    {
        abort_unless($this->canManage($issuer) && count($ids) >= 1 && count($ids) <= 10 && count(array_unique($ids)) === count($ids), 403);
        abort_unless($this->mode() === ($team !== null), 422, 'Choose the installed access scope.');
        sort($ids);
        $result = [];
        $combined = [];
        foreach ($ids as $id) {
            if ($team === null) {
                $role = $this->roles->show($id);
                $this->roles->assignable($issuer, $id);
                $permissions = $role['permissions'];
                $foreignGuard = DB::table('role_has_permissions as assignment')->useWritePdo()
                    ->join('permissions as permission', 'permission.id', '=', 'assignment.permission_id')
                    ->where('assignment.role_id', $id)->where('permission.guard_name', '<>', 'web')->exists();
                abort_unless(! $foreignGuard && array_diff($permissions, [PortalSession::ENTRY_PERMISSION]) === [], 422, 'Choose only registration-safe ordinary roles.');
                $definition = DB::table('roles')->whereNotNull('name_key')->useWritePdo()->where('id', $id)->value('definition_version');
                $name = $role['name'];
            } else {
                abort_unless(Str::isUuid($id), 422, 'Choose active roles belonging to this team.');
                abort_unless($team->active && $this->teams->global($issuer, TeamAccess::MEMBERS), 403);
                $role = DB::table('team_roles')->useWritePdo()->where('id', $id)->where('team_id', $team->getKey())->where('active', true)->first();
                abort_unless($role !== null, 422, 'Choose active roles belonging to this team.');
                $permissions = $this->memberships->rolePermissions($team, [$id]);
                abort_unless(array_diff($permissions, self::TEAM_PERMISSIONS) === [], 422, 'Choose only registration-safe ordinary roles.');
                $this->teams->assertRoleGrant($issuer, $team, $permissions);
                $definition = $role->definition_version;
                $name = (string) $role->name;
            }
            abort_unless((int) $definition >= 1 && (int) $definition <= RuntimeSettings::MAX_VERSION, 503);
            sort($permissions);
            $combined = array_merge($combined, $permissions);
            $result[] = ['id' => $id, 'name' => $name, 'definition_version' => (int) $definition, 'permissions' => $permissions];
        }
        abort_unless($team !== null || in_array(PortalSession::ENTRY_PERMISSION, $combined, true), 422, 'Choose a role providing application entry.');

        return $result;
    }

    public function team(?string $id): ?Team
    {
        abort_unless($this->mode() === ($id !== null), 422, 'Choose the installed access scope.');

        if ($id === null) {
            return null;
        }
        $team = Team::query()->useWritePdo()->whereKey($id)->where('active', true)->first();
        abort_unless($team !== null, 404);

        return $team;
    }

    public function teamLifecycle(?Team $team): ?int
    {
        if ($team === null) {
            return null;
        }

        // The general team version also increments for assignments. Only
        // lifecycle and definition changes invalidate a default team offer.
        return (int) DB::table('activity_log')->useWritePdo()->where('log_name', 'team')->where('scope_team_id', $team->getKey())
            ->whereIn('event', ['team.created', 'team.updated', 'team.archived', 'team.restored'])->max('revision');
    }

    /** @return array{issuer:User,team:?Team,snapshot:list<RoleSnapshot>}|null */
    public function validSelection(stdClass $row): ?array
    {
        if (! $row->issuer_user_id || ! $row->issuer_revision) {
            return null;
        }
        try {
            $issuer = User::query()->useWritePdo()->whereKey($row->issuer_user_id)->first();
            if ($issuer === null || (int) $issuer->access_revision !== (int) $row->issuer_revision || ! $this->canManage($issuer)) {
                return null;
            }
            $team = $this->team($row->team_id === null ? null : (string) $row->team_id);
            $lifecycle = $row->team_lifecycle_revision === null ? null : (int) $row->team_lifecycle_revision;
            if ($this->teamLifecycle($team) !== $lifecycle) {
                return null;
            }
            $expected = $this->decodeSnapshot($row);
            $confirmed = $this->snapshot($issuer, $team, array_column($expected, 'id'));
            if ($expected !== $confirmed) {
                return null;
            }

            return ['issuer' => $issuer, 'team' => $team, 'snapshot' => $confirmed];
        } catch (HttpExceptionInterface|ValidationException $error) {
            if ($error instanceof HttpExceptionInterface && $error->getStatusCode() >= 500) {
                throw $error;
            }

            return null;
        }
    }
}
