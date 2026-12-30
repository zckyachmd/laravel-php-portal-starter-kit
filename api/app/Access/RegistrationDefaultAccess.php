<?php

namespace App\Access;

use App\Auth\AccessSettings;
use App\Auth\MfaPolicyRules;
use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Realtime\AuthorizationInvalidation;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use App\Services\Settings\RuntimeSettings;
use App\Teams\TeamAccess;
use App\Teams\TeamMembershipService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/**
 * Narrow, versioned policy for *new public registrations*. Existing
 * admissions and invitation acceptance never depend on this service.
 *
 * @phpstan-type RoleSnapshot array{id:string,name:string,definition_version:int,permissions:list<string>}
 */
final class RegistrationDefaultAccess
{
    public const TEAM_PERMISSIONS = ['team.members.view'];

    private const TARGET_LIMIT = 30;

    public function __construct(
        private readonly InstallationProfile $installation,
        private readonly PortalSession $portal,
        private readonly TeamAccess $teams,
        private readonly TeamMembershipService $memberships,
        private readonly AppRoleDirectory $roles,
        private readonly RuntimeSettings $runtime,
        private readonly MfaPolicyRules $mfa,
    ) {}

    private function mode(): bool
    {
        return $this->installation->verifyMarker() === TeamsMode::TeamWorkspace;
    }

    private function policy(bool $lock = false): stdClass
    {
        $query = DB::table('portal_registration_default_access')->useWritePdo()->where('id', 1);
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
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
    private function decodeSnapshot(stdClass $row): array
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
    private function snapshot(User $issuer, ?Team $team, array $ids): array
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
                $definition = DB::table('app_role_definitions')->useWritePdo()->where('role_id', $id)->value('definition_version');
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

    private function team(?string $id): ?Team
    {
        abort_unless($this->mode() === ($id !== null), 422, 'Choose the installed access scope.');

        if ($id === null) {
            return null;
        }
        $team = Team::query()->useWritePdo()->whereKey($id)->where('active', true)->first();
        abort_unless($team !== null, 404);

        return $team;
    }

    private function teamLifecycle(?Team $team): ?int
    {
        if ($team === null) {
            return null;
        }

        // The general team version also increments for assignments. Only
        // lifecycle and definition changes invalidate a default team offer.
        return (int) DB::table('team_events')->useWritePdo()->where('team_id', $team->getKey())
            ->whereIn('action', ['team.created', 'team.updated', 'team.archived', 'team.restored'])->max('version');
    }

    /** @return array{issuer:User,team:?Team,snapshot:list<RoleSnapshot>}|null */
    private function validSelection(stdClass $row): ?array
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

    /** @return array<string,mixed> */
    public function presentation(User $actor): array
    {
        $version = $this->runtime->revision('authentication')['version'];
        $policy = $this->policy();
        $canManage = $this->canManage($actor);
        $enabled = (bool) $policy->enabled;
        $selection = $enabled && $canManage ? $this->validSelection($policy) : null;
        $snapshot = $enabled && $canManage ? $this->decodeSnapshot($policy) : [];
        $roleIds = array_column($snapshot, 'id');
        $teamId = $policy->team_id === null ? null : (string) $policy->team_id;
        abort_unless($version === $this->runtime->revision('authentication')['version'], 409, 'Policy changed. Reload current settings.');

        return [
            'enabled' => $enabled,
            'version' => $version,
            'mode' => $this->mode() ? 'team' : 'app',
            'can_manage' => $canManage,
            'stale' => $enabled && $canManage && $selection === null,
            'team_id' => $canManage ? $teamId : null,
            'team_name' => $selection !== null ? $selection['team']?->name : null,
            'roles' => array_map(fn (array $role): array => ['id' => $role['id'], 'name' => $role['name'], 'permissions' => $role['permissions']], $snapshot),
            'requires_mfa' => $selection !== null && $this->mfa->requiresTargets($teamId, $roleIds),
        ];
    }

    /** @param list<string> $ids */
    public function change(User $actor, bool $enabled, ?string $teamId, array $ids, int $version): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        abort_unless($this->canManage($actor), 403);
        $policy = $this->policy(lock: true);
        abort_unless($this->runtime->revision('authentication', true)['version'] === $version, 409, 'Policy changed. Reload current settings.');
        $team = $enabled ? $this->team($teamId) : null;
        abort_unless($enabled || ($teamId === null && $ids === []), 422);
        $snapshot = $enabled ? $this->snapshot($actor, $team, $ids) : [];
        $previous = $this->decodeSnapshot($policy);
        $lifecycle = $this->teamLifecycle($team);
        if ((bool) $policy->enabled === $enabled
            && (! $enabled || ((int) $policy->issuer_user_id === (int) $actor->getKey()
                && (int) $policy->issuer_revision === (int) $actor->access_revision
                && $policy->team_id === $team?->getKey()
                && (string) $policy->team_lifecycle_revision === (string) $lifecycle
                && $previous === $snapshot))) {
            return;
        }
        $generation = (int) $policy->generation + 1;
        abort_if($generation > RuntimeSettings::MAX_VERSION, 503);
        $next = $this->runtime->advance('authentication', $version);
        DB::table('portal_registration_default_access')->where('id', 1)->where('generation', $policy->generation)->update([
            'enabled' => $enabled, 'generation' => $generation, 'issuer_user_id' => $enabled ? $actor->getKey() : null,
            'issuer_revision' => $enabled ? $actor->access_revision : null, 'team_id' => $team?->getKey(),
            'team_lifecycle_revision' => $lifecycle, 'role_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR), 'updated_at' => now(),
        ]);
        $this->runtime->audit($actor, 'authentication', $next,
            ['default_access_enabled' => (bool) $policy->enabled, 'default_access_generation' => (int) $policy->generation,
                'default_access_team_id' => $policy->team_id, 'default_access_role_ids' => array_column($previous, 'id'), 'default_access_role_count' => count($previous)],
            ['default_access_enabled' => $enabled, 'default_access_generation' => $generation,
                'default_access_team_id' => $team?->getKey(), 'default_access_role_ids' => array_column($snapshot, 'id'), 'default_access_role_count' => count($snapshot)]);
        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::AccessPolicy, $next);
        app(Invalidation::class)->afterCommit($actor, InvalidationTopic::MfaPolicy, $next);
    }

    /** @return array{items:list<array{id:string,name:string,permissions:list<string>,requires_mfa:bool}>,truncated:bool} */
    public function targets(User $actor, ?string $teamId, string $search): array
    {
        abort_unless($this->canManage($actor), 403);
        $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower(trim($search))).'%';
        if ($this->mode() && $teamId === null) {
            $rows = DB::table('teams')->useWritePdo()->where('active', true)->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$like])->orderBy('name')->orderBy('id')->limit(self::TARGET_LIMIT + 1)->get(['id', 'name']);

            return ['items' => $rows->take(self::TARGET_LIMIT)->map(fn ($r): array => ['id' => (string) $r->id, 'name' => (string) $r->name, 'permissions' => [], 'requires_mfa' => $this->mfa->requiresTargets((string) $r->id, [])])->values()->all(), 'truncated' => $rows->count() > self::TARGET_LIMIT];
        }
        $team = $this->team($teamId);
        if ($team === null) {
            $query = DB::table('roles as role')->useWritePdo()->join('app_role_definitions as d', 'd.role_id', '=', 'role.id')
                ->where('role.guard_name', 'web')->whereNull('d.archived_at')->whereNull('d.system_kind')
                ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('role_has_permissions as rp')->join('permissions as p', 'p.id', '=', 'rp.permission_id')->whereColumn('rp.role_id', 'role.id')->where('p.name', '<>', PortalSession::ENTRY_PERMISSION));
        } else {
            $query = DB::table('team_roles as role')->useWritePdo()->where('role.active', true)->where('role.team_id', $teamId)
                ->whereNotExists(fn ($q) => $q->selectRaw('1')->from('team_role_permissions as p')->whereColumn('p.team_role_id', 'role.id')->whereNotIn('p.permission_key', self::TEAM_PERMISSIONS));
        }
        $rows = $query->whereRaw("LOWER(role.name) LIKE ? ESCAPE '!'", [$like])->orderBy('role.name')->orderBy('role.id')->limit(self::TARGET_LIMIT + 1)->get(['role.id', 'role.name']);
        $items = [];
        foreach ($rows->take(self::TARGET_LIMIT) as $row) {
            try {
                // For the initial narrow catalog, app roles must independently
                // provide entry. Empty team roles are valid ordinary roles.
                $snapshot = $this->snapshot($actor, $team, [(string) $row->id])[0];
            } catch (HttpExceptionInterface|ValidationException $error) {
                if ($error instanceof HttpExceptionInterface && $error->getStatusCode() >= 500) {
                    throw $error;
                }

                continue;
            }
            $items[] = ['id' => $snapshot['id'], 'name' => $snapshot['name'], 'permissions' => $snapshot['permissions'], 'requires_mfa' => $this->mfa->requiresTargets($teamId, [$snapshot['id']])];
        }

        return ['items' => $items, 'truncated' => $rows->count() > self::TARGET_LIMIT];
    }

    /** Only called from the successful public-registration transaction. */
    public function stamp(User $user, int $authVersion): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class);
        $policy = $this->policy(lock: true);
        if (! (bool) $policy->enabled) {
            return;
        }
        $id = (string) Str::uuid7();
        $valid = $this->validSelection($policy) !== null;
        // A stale policy is audited once even when the registration itself can
        // still proceed. No future recipient can revive this intent.
        abort_unless($policy->issuer_user_id !== null && $policy->issuer_revision !== null, 503);
        DB::table('portal_registration_default_intents')->insert([
            'id' => $id, 'user_id' => $user->getKey(), 'recipient_access_revision' => (int) $user->fresh()->access_revision, 'generation' => $policy->generation, 'auth_version' => $authVersion,
            'issuer_user_id' => $policy->issuer_user_id, 'issuer_revision' => $policy->issuer_revision, 'team_id' => $policy->team_id,
            'team_lifecycle_revision' => $policy->team_lifecycle_revision, 'role_snapshot' => $policy->role_snapshot,
            'state' => $valid ? 'pending' : 'skipped', 'resolution' => $valid ? null : 'stale_policy',
            'resolved_at' => $valid ? null : now(), 'expires_at' => now()->addDays(7), 'created_at' => now(), 'updated_at' => now(),
        ]);
        if (! $valid) {
            app(AdmissionAccess::class)->record('default_access', $id, null, 'skipped_stale_policy', 1);
        }
    }

    public function pending(User $user): bool
    {
        return DB::table('portal_registration_default_intents')->useWritePdo()->where('user_id', $user->getKey())->where('state', 'pending')->exists();
    }

    private function pendingIntent(User $user, bool $lock = false): ?stdClass
    {
        $query = DB::table('portal_registration_default_intents')->useWritePdo()->where('user_id', $user->getKey())->where('state', 'pending');

        return ($lock ? $query->lockForUpdate() : $query)->first();
    }

    private function whollyUnassigned(User $user): bool
    {
        return ! $user->roles()->useWritePdo()->exists() && ! $user->permissions()->useWritePdo()->exists()
            && (! $this->mode() || ! DB::table('team_memberships')->useWritePdo()->where('user_id', $user->getKey())->exists())
            && ! DB::table('portal_access_requests')->useWritePdo()->where('user_id', $user->getKey())->exists();
    }

    private function matchesPolicy(stdClass $intent): bool
    {
        $policy = $this->policy();
        $current = app(AccessSettings::class)->current();

        return (bool) $policy->enabled && $current['registration_enabled']
            && (int) $intent->generation === (int) $policy->generation
            && (int) $intent->auth_version === $current['version']
            && (int) $intent->issuer_user_id === (int) $policy->issuer_user_id && (int) $intent->issuer_revision === (int) $policy->issuer_revision
            && $intent->team_id === $policy->team_id && (string) $intent->team_lifecycle_revision === (string) $policy->team_lifecycle_revision
            && $this->decodeSnapshot($intent) === $this->decodeSnapshot($policy)
            && now()->lt(Carbon::parse($intent->expires_at));
    }

    public function prospectiveMfa(User $user): bool
    {
        if (! $user->hasVerifiedEmail() || ! $user->isActive()) {
            return false;
        }
        $intent = $this->pendingIntent($user);
        if ($intent === null || (int) $intent->recipient_access_revision !== (int) $user->access_revision || ! $this->whollyUnassigned($user) || ! $this->matchesPolicy($intent) || $this->validSelection($intent) === null) {
            return false;
        }

        return $this->mfa->requiresTargets($intent->team_id === null ? null : (string) $intent->team_id, array_column($this->decodeSnapshot($intent), 'id'));
    }

    /** Claim only the current account's stamped intent, never caller-supplied IDs. */
    public function activate(Request $request): void
    {
        $account = $this->portal->user();
        abort_unless($account !== null, 401);
        DB::transaction(function () use ($account, $request): void {
            AccessMutationLock::acquire();
            $user = User::query()->useWritePdo()->whereKey($account->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($this->portal->validCredentialSession($request, $user), 403);
            Auth::guard('web')->setUser($user);
            $intent = $this->pendingIntent($user, true);
            if ($intent === null) {
                return;
            }
            $this->runtime->revision('authentication', true);
            // Only retire a legitimate authenticated attempt. Do not consume an
            // intent on an incomplete verification/password/MFA workflow.
            $state = $this->portal->stateForUser($request, $user);
            abort_unless(in_array($state, ['access_required', 'authenticated', 'team_workspace'], true), 403);
            if ($state !== 'access_required' || (int) $intent->recipient_access_revision !== (int) $user->access_revision || ! $this->whollyUnassigned($user)) {
                $this->resolve($intent, 'skipped', 'existing_access');

                return;
            }
            $selection = $this->matchesPolicy($intent) ? $this->validSelection($intent) : null;
            if ($selection === null || $selection['issuer']->is($user)) {
                $this->resolve($intent, 'skipped', 'stale_policy');

                return;
            }
            $issuer = User::query()->useWritePdo()->whereKey($selection['issuer']->getKey())->lockForUpdate()->firstOrFail();
            $team = $selection['team'] === null ? null : $this->memberships->lockTeam((string) $selection['team']->getKey());
            // Check the security gates under the same lock as grant, including
            // prospective target MFA. A race can only delay, never bypass.
            $ids = array_column($selection['snapshot'], 'id');
            if ($this->mfa->requiresTargets($team?->getKey(), $ids)) {
                abort_unless($this->portal->validFactorProof($request, $user) || $this->portal->validPasskeyProof($request, $user), 403);
            }
            $before = AppAdminInvariant::before();
            if ($team === null) {
                foreach ($ids as $id) {
                    abort_unless($this->roles->grantLocked($issuer, $user, $id), 409);
                }
                abort_unless(User::query()->whereKey($user->getKey())->where('access_revision', '<', RuntimeSettings::MAX_VERSION)->increment('access_revision') === 1, 503);
                app(AuthorizationInvalidation::class)->accounts([(int) $user->getKey()]);
            } else {
                $membership = $this->memberships->grantLocked($team, $user, $ids, false);
                $this->memberships->recordChangeLocked($team, $issuer, 'member.assigned', (string) $membership->getKey(), ['role_ids' => $ids, 'team_admin' => false, 'source' => 'registration_default']);
            }
            AppAdminInvariant::assertPreserved($before);
            $this->resolve($intent, 'granted', 'approved_default');
        });
    }

    private function resolve(stdClass $intent, string $state, string $reason): void
    {
        abort_unless(DB::table('portal_registration_default_intents')->where('id', $intent->id)->where('state', 'pending')->update(['state' => $state, 'resolution' => $reason, 'resolved_at' => now(), 'updated_at' => now()]) === 1, 409);
        app(AdmissionAccess::class)->record('default_access', (string) $intent->id, null, $state.'_'.$reason, 1);
    }
}
