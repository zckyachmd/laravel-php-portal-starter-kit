<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Access\AccessRequestService;
use App\Access\AppAdminInvariant;
use App\Access\AppRoleDirectory;
use App\Access\InvitationService;
use App\Access\PermissionCatalog;
use App\Access\UserDirectoryQuery;
use App\Auth\DatabaseSessions;
use App\Auth\PasskeyAvailability;
use App\Auth\PortalSession;
use App\Auth\RecoveryCodeRotation;
use App\Inbox\AccountInbox;
use App\Inbox\AccountNoticeType;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Realtime\AuthorizationInvalidation;
use App\Teams\TeamMembershipService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\DisableTwoFactorAuthentication;
use Laravel\Passkeys\Actions\DeletePasskey;

final class UsersController
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly AppRoleDirectory $roles,
        private readonly InstallationProfile $profile,
        private readonly DatabaseSessions $sessions,
        private readonly UserDirectoryQuery $directory,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $actor = $this->authorize($request);
        $filters = $request->validate([
            ...UserDirectoryQuery::filterRules(),
            'role_q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000000'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        $query = $this->directory->filtered($filters);
        $total = (clone $query)->count();
        $perPage = (int) ($filters['per_page'] ?? 20);
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min((int) ($filters['page'] ?? 1), $lastPage);
        $rows = $this->directory->ordered($query, $filters)->forPage($page, $perPage)->get($this->directory->summaryColumns());
        $summaries = $this->directory->summaries($rows->all(), includePresence: true);
        $actions = $this->actions($actor);
        $targets = ($actions['can_manage'] || $actions['can_assign'] || $actions['can_recover_security'])
            ? User::query()->useWritePdo()->with(['roles.permissions', 'permissions'])->withCount('passkeys')->whereIn('id', $rows->pluck('id'))->get()->keyBy('id')
            : collect();
        $protected = $this->protectedAccounts([$actor->getKey(), ...$rows->pluck('id')->all()]);
        $summaries = array_map(function (array $summary) use ($actor, $actions, $targets, $protected): array {
            $target = $targets->get($summary['id']);

            return [...$summary, ...$this->accountActions($actor, $target, $actions, $protected)];
        }, $summaries);
        $counts = DB::table('users')->useWritePdo()->selectRaw('COUNT(*) AS total, COUNT(deactivated_at) AS inactive')->first();
        abort_unless($counts !== null, 503);
        $roleOptions = DB::table('roles')->useWritePdo()
            ->join('app_role_definitions as definition', 'definition.role_id', '=', 'roles.id')
            ->where('roles.guard_name', 'web')->whereNull('definition.archived_at');
        $roleSearch = trim($filters['role_q'] ?? '');
        if ($roleSearch !== '') {
            $like = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($roleSearch)).'%';
            $roleOptions->whereRaw("LOWER(roles.name) LIKE ? ESCAPE '!'", [$like]);
        }
        $roleRows = $roleOptions->orderByRaw('LOWER(roles.name)')->orderBy('roles.id')
            ->limit(101)->get(['roles.id', 'roles.name']);

        return response()->json([
            'data' => $summaries,
            'meta' => ['current_page' => $page, 'per_page' => $perPage, 'total' => $total, 'last_page' => $lastPage],
            'stats' => ['total' => (int) $counts->total, 'active' => (int) $counts->total - (int) $counts->inactive, 'inactive' => (int) $counts->inactive],
            'teams_enabled' => $this->profile->verifyMarker() === TeamsMode::TeamWorkspace,
            'role_filters' => $roleRows->take(100)->map(fn ($role) => ['id' => (string) $role->id, 'name' => (string) $role->name])->values()->all(),
            'role_filters_truncated' => $roleRows->count() > 100,
            ...$this->actions($actor),
        ]);
    }

    public function show(Request $request, string $user): JsonResponse
    {
        $actor = $this->authorize($request);

        return $this->detail($this->numericId($user), $actor);
    }

    public function updateAppRoles(Request $request, string $user): JsonResponse
    {
        $actor = $this->authorize($request, 'users.assign');
        $id = $this->numericId($user);
        $this->assertFields($request, ['version', 'role_ids']);
        $validated = $request->validate([
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'role_ids' => ['present', 'array', 'list', 'max:100'],
            'role_ids.*' => ['required', 'string', 'distinct:strict', 'regex:/\A[1-9][0-9]{0,18}\z/'],
        ]);
        DB::transaction(function () use ($request, $actor, $id, $validated): void {
            [$lockedActor, $target] = $this->lockMutation($request, $actor, $id, $validated['version'], 'users.assign');
            $this->assertAccountAuthority($lockedActor, $target);
            $current = $target->roles()->pluck('roles.id')->map(fn ($role) => (string) $role)->all();
            $desired = $validated['role_ids'];
            foreach ($desired as $role) {
                $this->numericId($role);
            }
            $added = array_values(array_diff($desired, $current));
            $removed = array_values(array_diff($current, $desired));
            // A protected existing role must be retained. Ordinary role mutation never
            // assigns or removes that role, even if the caller asks for a full set.
            foreach ([...$added, ...$removed] as $role) {
                $this->roles->assignable($lockedActor, $role);
            }
            if ($added === [] && $removed === []) {
                return;
            }
            $before = AppAdminInvariant::before();
            foreach ($added as $role) {
                $this->roles->grantLocked($lockedActor, $target, $role);
            }
            app(InvitationService::class)->supersedeByDirectAssignmentLocked($lockedActor, $target, null, $added);
            foreach ($removed as $role) {
                $this->roles->removeLocked($lockedActor, $target, $role);
            }
            AppAdminInvariant::assertPreserved($before);
            $this->bumpRevision($target);
            if ($added !== []) {
                $target->unsetRelations();
                app(AccessRequestService::class)->supersedeByDirectAssignmentLocked($lockedActor, $target, null);
            }
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $this->detail($id, $actor);
    }

    public function updateStatus(Request $request, string $user): JsonResponse
    {
        $actor = $this->authorize($request, 'users.manage');
        $id = $this->numericId($user);
        $this->assertFields($request, ['version', 'active', 'reason']);
        $validated = $request->validate([
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'active' => ['required', 'boolean:strict'],
            'reason' => ['required', 'string', 'max:500'],
        ]);
        $reason = $this->reason($validated['reason']);
        DB::transaction(function () use ($request, $actor, $id, $validated, $reason): void {
            [$lockedActor, $target] = $this->lockMutation($request, $actor, $id, $validated['version'], 'users.manage');
            $this->assertAccountAuthority($lockedActor, $target);
            if ($target->isActive() === $validated['active']) {
                return;
            }
            $before = AppAdminInvariant::before();
            if (! $validated['active']) {
                app(TeamMembershipService::class)->assertCanDeactivateUserLocked($target);
                $this->revokeSessionsLocked($target);
            }
            $target->forceFill(['deactivated_at' => $validated['active'] ? null : now()])->save();
            AppAdminInvariant::assertPreserved($before);
            $this->bumpRevision($target);
            $this->record($lockedActor, $target, $validated['active'] ? 'account_activated' : 'account_deactivated', $reason);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $this->detail($id, $actor);
    }

    public function revokeSessions(Request $request, string $user): JsonResponse
    {
        $actor = $this->authorize($request, 'users.manage');
        $id = $this->numericId($user);
        $this->assertFields($request, ['version', 'reason']);
        $validated = $request->validate([
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'reason' => ['required', 'string', 'max:500'],
        ]);
        $reason = $this->reason($validated['reason']);
        DB::transaction(function () use ($request, $actor, $id, $validated, $reason): void {
            [$lockedActor, $target] = $this->lockMutation($request, $actor, $id, $validated['version'], 'users.manage');
            $this->assertAccountAuthority($lockedActor, $target);
            $this->revokeSessionsLocked($target);
            $this->bumpRevision($target);
            $this->record($lockedActor, $target, 'account_sessions_revoked', $reason);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $this->detail($id, $actor);
    }

    public function resetAuthenticator(Request $request, string $user): JsonResponse
    {
        return $this->recoverSecurity($request, $user, 'authenticator');
    }

    public function removePasskeys(Request $request, string $user): JsonResponse
    {
        return $this->recoverSecurity($request, $user, 'passkeys');
    }

    private function recoverSecurity(Request $request, string $user, string $factor): JsonResponse
    {
        $actor = $this->authorize($request, 'users.security.recover');
        $id = $this->numericId($user);
        abort_unless($request->isJson() && $request->query->count() === 0, 422);
        $this->assertFields($request, ['version', 'reason', 'current_password']);
        $validated = $request->validate([
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'reason' => ['required', 'string', 'max:500'],
            'current_password' => ['required', 'string', 'regex:/\\A[^\\x00]{1,72}\\z/'],
        ]);
        $reason = $this->reason($validated['reason']);
        DB::transaction(function () use ($request, $actor, $id, $validated, $reason, $factor): void {
            [$lockedActor, $target] = $this->lockMutation($request, $actor, $id, $validated['version'], 'users.security.recover', $validated['current_password']);
            $this->assertAccountAuthority($lockedActor, $target);
            abort_if(isset($this->protectedAccounts([$target->getKey()])[(string) $target->getKey()]), 403, 'Protected accounts cannot be recovered by an administrator.');
            abort_unless($target->isActive() && $target->hasVerifiedEmail(), 409, 'The target must be an active verified account.');
            $eligible = $this->securityEligibility($target);
            $allowed = $factor === 'authenticator' ? $eligible['can_reset_totp'] : $eligible['can_remove_passkeys'];
            abort_unless($allowed, 409, 'Keep a usable independent enrolled authentication factor. Use verified identity recovery if the last factor is unavailable.');
            // Retain strong authentication; an administrative operation must not turn an MFA account into a password-only account.
            $this->revokeSessionsLocked($target);
            if ($factor === 'authenticator') {
                $target->forceFill(['passkey_factor_required' => true])->save();
                app(DisableTwoFactorAuthentication::class)($target);
                $target->forceFill(['two_factor_recovery_code_total' => null, 'two_factor_enrollment_owner' => null, 'two_factor_enrollment_verified_at' => null])->save();
            } else {
                $delete = app(DeletePasskey::class);
                foreach ($target->passkeys()->lockForUpdate()->get() as $passkey) {
                    $delete($target, $passkey);
                }
                $target->forceFill(['passkey_factor_required' => false])->save();
            }
            $this->bumpRevision($target);
            $this->record($lockedActor, $target, $factor === 'authenticator' ? 'account_authenticator_reset' : 'account_passkeys_removed', $reason);
            app(AccountInbox::class)->record($target, $factor === 'authenticator' ? AccountNoticeType::AuthenticatorResetByAdmin : AccountNoticeType::PasskeysRemovedByAdmin);
        });
        $request->session()->forget(['auth.password_confirmed_at', 'portal.passkey_confirmed_at']);

        return $this->detail($id, $actor);
    }

    /** @return array{User,User} */
    private function lockMutation(Request $request, User $actor, int $id, int $version, string $permission, ?string $password = null): array
    {
        AccessMutationLock::acquire();
        $lockedActor = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
        $actor->refresh();
        $actor->unsetRelations();
        $this->authorize($request, $permission);
        abort_unless($lockedActor->isActive() && hash_equals($this->portal->credentialFingerprint($lockedActor), (string) $request->session()->get('portal.credential_proof')), 403);
        if ($password !== null) {
            abort_unless(filled($lockedActor->getAuthPassword()), 403, 'Password confirmation is unavailable.');
            if (! Hash::check($password, $lockedActor->getAuthPassword())) {
                throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
            }
        } else {
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
        }
        $target = User::query()->whereKey($id)->lockForUpdate()->firstOrFail();
        abort_if($lockedActor->is($target), 403, 'Manage your own account from My account.');
        abort_unless((int) $target->access_revision === $version, 409, 'The account changed. Reload its current access.');

        return [$lockedActor, $target];
    }

    private function assertAccountAuthority(User $actor, User $target): void
    {
        $target->unsetRelations();
        $actor->unsetRelations();
        abort_unless($this->hasAccountAuthority($actor, $target), 403, 'This account is outside your administrative authority.');
    }

    private function protectedAccounts(array $ids): array
    {
        return DB::table('model_has_roles as assignment')->useWritePdo()
            ->join('app_role_definitions as definition', 'definition.role_id', '=', 'assignment.role_id')
            ->whereIn('assignment.model_id', $ids)->where('assignment.model_type', User::class)
            ->whereNotNull('definition.system_kind')->whereNull('definition.archived_at')
            ->distinct()->pluck('assignment.model_id')->mapWithKeys(fn ($id) => [(string) $id => true])->all();
    }

    private function hasAccountAuthority(User $actor, User $target, ?array $protected = null): bool
    {
        if (array_diff($this->portal->grantedCapabilities($target), $this->portal->grantedCapabilities($actor)) !== []) {
            return false;
        }
        $protected ??= $this->protectedAccounts([$actor->getKey(), $target->getKey()]);

        return ! isset($protected[(string) $target->getKey()]) || isset($protected[(string) $actor->getKey()]);
    }

    /** @return array{can_reset_totp:bool,can_remove_passkeys:bool} */
    private function securityEligibility(User $target): array
    {
        $totp = $this->portal->hasConfirmedFactor($target);
        $passkeys = $target->getAttribute('passkeys_count') ?? $target->passkeys()->count();
        $pending = filled($target->two_factor_enrollment_owner) || $target->two_factor_enrollment_verified_at !== null;

        return [
            'can_reset_totp' => ! $pending && $totp && $passkeys > 0 && app(PasskeyAvailability::class)->enabled(),
            'can_remove_passkeys' => ! $pending && $totp && $passkeys > 0 && filled($target->getAuthPassword()),
        ];
    }

    /** @return array{can_manage:bool,can_assign:bool,can_reset_totp:bool,can_remove_passkeys:bool} */
    private function accountActions(User $actor, ?User $target, array $actions, ?array $protected = null): array
    {
        $authority = $target !== null && ! $actor->is($target)
            && ($actions['can_manage'] || $actions['can_assign'] || $actions['can_recover_security'])
            && $this->hasAccountAuthority($actor, $target, $protected);
        $security = ['can_reset_totp' => false, 'can_remove_passkeys' => false];
        if ($authority && $actions['can_recover_security'] && $target->isActive() && $target->hasVerifiedEmail()) {
            $protected ??= $this->protectedAccounts([$target->getKey()]);
            if (! isset($protected[(string) $target->getKey()])) {
                $security = $this->securityEligibility($target);
            }
        }

        return ['can_manage' => $actions['can_manage'] && $authority, 'can_assign' => $actions['can_assign'] && $authority, ...$security];
    }

    private function revokeSessionsLocked(User $target): void
    {
        $this->sessions->revoke($target);
        app(RecoveryCodeRotation::class)->forgetUser($target);
        $target->forceFill(['remember_token' => Str::random(60)])->save();
        // This also invalidates a concurrent session request with an older credential proof.
        $target->increment('auth_security_version');
    }

    private function bumpRevision(User $target): void
    {
        abort_if((int) $target->access_revision >= 9007199254740990, 503);
        $target->increment('access_revision');
        app(AuthorizationInvalidation::class)->accounts([(int) $target->getKey()]);
    }

    private function record(User $actor, User $target, string $event, string $reason): void
    {
        DB::table('user_admin_events')->insert([
            'id' => (string) Str::uuid7(), 'actor_user_id' => $actor->getKey(),
            'target_user_id' => $target->getKey(), 'event' => $event, 'reason' => $reason, 'created_at' => now(),
        ]);
    }

    /** @param list<string> $fields */
    private function assertFields(Request $request, array $fields): void
    {
        if (array_diff(array_keys($request->all()), $fields) !== []) {
            throw ValidationException::withMessages(['request' => ['Only this account action can be submitted.']]);
        }
    }

    private function reason(string $reason): string
    {
        $reason = trim($reason);
        if ($reason === '') {
            throw ValidationException::withMessages(['reason' => ['Explain the account administration action.']]);
        }

        return $reason;
    }

    private function detail(int $id, User $actor): JsonResponse
    {
        $row = DB::table('users')->useWritePdo()->where('id', $id)->first([...$this->directory->summaryColumns(), 'users.created_at', 'users.two_factor_confirmed_at']);
        abort_unless($row !== null, 404);
        $summary = $this->directory->summaries([$row], includePresence: true)[0];
        $memberships = [];
        if ($this->profile->verifyMarker() === TeamsMode::TeamWorkspace) {
            $memberships = DB::table('team_memberships as membership')->useWritePdo()->join('teams', 'teams.id', '=', 'membership.team_id')
                ->where('membership.user_id', $id)->where('membership.active', true)->where('teams.active', true)
                ->orderBy('teams.name')->orderBy('teams.id')->get(['teams.id', 'teams.name', 'membership.team_admin'])
                ->map(fn ($team) => ['id' => (string) $team->id, 'name' => (string) $team->name, 'team_admin' => (bool) $team->team_admin])->values()->all();
        }
        $actions = $this->accountActions($actor, User::query()->useWritePdo()->findOrFail($id), $this->actions($actor));
        $assignable = [];
        if ($actions['can_assign'] && $summary['status'] === 'active' && $summary['email_verified']) {
            $permissions = $this->portal->grantedCapabilities($actor);
            $candidates = DB::table('roles')->useWritePdo()->join('app_role_definitions as definition', 'definition.role_id', '=', 'roles.id')
                ->where('roles.guard_name', 'web')->whereNull('definition.archived_at')->whereNull('definition.system_kind')
                ->orderBy('roles.name')->get(['roles.id', 'roles.name']);
            $byRole = DB::table('role_has_permissions')->useWritePdo()->join('permissions', 'permissions.id', '=', 'role_has_permissions.permission_id')
                ->whereIn('role_has_permissions.role_id', $candidates->pluck('id'))->get(['role_has_permissions.role_id', 'permissions.name'])->groupBy('role_id');
            foreach ($candidates as $role) {
                $keys = ($byRole->get($role->id) ?? collect())->pluck('name')->all();
                $catalog = PermissionCatalog::availableGlobal();
                $valid = array_diff($keys, $permissions) === [] && array_diff($keys, array_keys($catalog)) === [];
                foreach ($keys as $key) {
                    $valid = $valid && isset($catalog[$key]) && array_diff($catalog[$key]['requires'], $keys) === [];
                }
                if ($valid) {
                    $assignable[] = ['id' => (string) $role->id, 'name' => (string) $role->name];
                }
            }
        }

        return response()->json([
            'user' => [...$summary, ...$actions, 'created_at' => Carbon::parse($row->created_at, 'UTC')->toISOString(),
                'memberships' => $memberships,
                'security' => ['mfa_enrolled' => $row->two_factor_confirmed_at !== null,
                    'passkey_count' => DB::table('passkeys')->useWritePdo()->where('user_id', $id)->count()]],
            ...$actions, 'assignable_app_roles' => $assignable,
        ]);
    }

    /** @return array{can_manage:bool,can_assign:bool,can_recover_security:bool} */
    private function actions(User $actor): array
    {
        $permissions = $this->portal->grantedCapabilities($actor);

        return ['can_manage' => in_array('users.manage', $permissions, true), 'can_assign' => in_array('users.assign', $permissions, true), 'can_recover_security' => in_array('users.security.recover', $permissions, true) && filled($actor->getAuthPassword())];
    }

    private function authorize(Request $request, ?string $permission = null): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        $permissions = $this->portal->grantedCapabilities($actor);
        abort_unless(in_array('users.view', $permissions, true) && ($permission === null || in_array($permission, $permissions, true)), 403);

        return $actor;
    }

    private function numericId(string $id): int
    {
        abort_unless(preg_match('/\A[1-9][0-9]{0,18}\z/', $id) === 1 && (string) (int) $id === $id, 404);

        return (int) $id;
    }
}
