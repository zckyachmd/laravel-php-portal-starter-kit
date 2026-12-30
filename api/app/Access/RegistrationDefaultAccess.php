<?php

namespace App\Access;

use App\Auth\AccessSettings;
use App\Auth\MfaPolicyRules;
use App\Auth\PortalSession;
use App\Models\User;
use App\Realtime\AuthorizationInvalidation;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use App\Services\Settings\RuntimeSettings;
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
 */
final class RegistrationDefaultAccess
{
    public const TEAM_PERMISSIONS = RegistrationDefaultSelection::TEAM_PERMISSIONS;

    private const TARGET_LIMIT = 30;

    public function __construct(
        private readonly PortalSession $portal,
        private readonly TeamMembershipService $memberships,
        private readonly AppRoleDirectory $roles,
        private readonly RuntimeSettings $runtime,
        private readonly MfaPolicyRules $mfa,
        private readonly RegistrationDefaultSelection $selection,
    ) {}

    public function canManage(User $actor): bool
    {
        return $this->selection->canManage($actor);
    }

    /** @return array<string,mixed> */
    public function presentation(User $actor): array
    {
        $version = $this->runtime->revision('authentication')['version'];
        $policy = $this->selection->policy();
        $canManage = $this->canManage($actor);
        $enabled = (bool) $policy->enabled;
        $selection = $enabled && $canManage ? $this->selection->validSelection($policy) : null;
        $snapshot = $enabled && $canManage ? $this->selection->decodeSnapshot($policy) : [];
        $roleIds = array_column($snapshot, 'id');
        $teamId = $policy->team_id === null ? null : (string) $policy->team_id;
        abort_unless($version === $this->runtime->revision('authentication')['version'], 409, 'Policy changed. Reload current settings.');

        return [
            'enabled' => $enabled,
            'version' => $version,
            'mode' => $this->selection->mode() ? 'team' : 'app',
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
        $policy = $this->selection->policy(lock: true);
        abort_unless($this->runtime->revision('authentication', true)['version'] === $version, 409, 'Policy changed. Reload current settings.');
        $team = $enabled ? $this->selection->team($teamId) : null;
        abort_unless($enabled || ($teamId === null && $ids === []), 422);
        $snapshot = $enabled ? $this->selection->snapshot($actor, $team, $ids) : [];
        $previous = $this->selection->decodeSnapshot($policy);
        $lifecycle = $this->selection->teamLifecycle($team);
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
        if ($this->selection->mode() && $teamId === null) {
            $rows = DB::table('teams')->useWritePdo()->where('active', true)->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$like])->orderBy('name')->orderBy('id')->limit(self::TARGET_LIMIT + 1)->get(['id', 'name']);

            return ['items' => $rows->take(self::TARGET_LIMIT)->map(fn ($r): array => ['id' => (string) $r->id, 'name' => (string) $r->name, 'permissions' => [], 'requires_mfa' => $this->mfa->requiresTargets((string) $r->id, [])])->values()->all(), 'truncated' => $rows->count() > self::TARGET_LIMIT];
        }
        $team = $this->selection->team($teamId);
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
                $snapshot = $this->selection->snapshot($actor, $team, [(string) $row->id])[0];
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
        $policy = $this->selection->policy(lock: true);
        if (! (bool) $policy->enabled) {
            return;
        }
        $id = (string) Str::uuid7();
        $valid = $this->selection->validSelection($policy) !== null;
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
            && (! $this->selection->mode() || ! DB::table('team_memberships')->useWritePdo()->where('user_id', $user->getKey())->exists())
            && ! DB::table('portal_access_requests')->useWritePdo()->where('user_id', $user->getKey())->exists();
    }

    private function matchesPolicy(stdClass $intent): bool
    {
        $policy = $this->selection->policy();
        $current = app(AccessSettings::class)->current();

        return (bool) $policy->enabled && $current['registration_enabled']
            && (int) $intent->generation === (int) $policy->generation
            && (int) $intent->auth_version === $current['version']
            && (int) $intent->issuer_user_id === (int) $policy->issuer_user_id && (int) $intent->issuer_revision === (int) $policy->issuer_revision
            && $intent->team_id === $policy->team_id && (string) $intent->team_lifecycle_revision === (string) $policy->team_lifecycle_revision
            && $this->selection->decodeSnapshot($intent) === $this->selection->decodeSnapshot($policy)
            && now()->lt(Carbon::parse($intent->expires_at));
    }

    public function prospectiveMfa(User $user): bool
    {
        if (! $user->hasVerifiedEmail() || ! $user->isActive()) {
            return false;
        }
        $intent = $this->pendingIntent($user);
        if ($intent === null || (int) $intent->recipient_access_revision !== (int) $user->access_revision || ! $this->whollyUnassigned($user) || ! $this->matchesPolicy($intent) || $this->selection->validSelection($intent) === null) {
            return false;
        }

        return $this->mfa->requiresTargets($intent->team_id === null ? null : (string) $intent->team_id, array_column($this->selection->decodeSnapshot($intent), 'id'));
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
            $selection = $this->matchesPolicy($intent) ? $this->selection->validSelection($intent) : null;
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
