<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Access\AccessRequestService;
use App\Access\InvitationService;
use App\Access\JoinCodeService;
use App\Access\PermissionCatalog;
use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Teams\TeamAccess;
use App\Teams\TeamMembershipService;
use App\Teams\TeamReadModel;
use App\Teams\TeamWorkspaceAccess;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class TeamsController
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly TeamAccess $access,
        private readonly TeamMembershipService $memberships,
        private readonly TeamReadModel $read,
        private readonly AccessRequestService $requests,
        private readonly AccessSettings $settings,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->global($actor), 403);
        $input = $request->validate([
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'status' => ['sometimes', 'in:active,archived,all'],
            'sort' => ['sometimes', 'in:name,members,effective_admins,created'],
            'direction' => ['sometimes', 'in:asc,desc'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ]);

        return $this->json($this->read->directory(trim($input['search'] ?? ''), $input['status'] ?? 'all', $input['sort'] ?? 'name', $input['direction'] ?? 'asc', (int) ($input['page'] ?? 1)));
    }

    public function show(Request $request, string $team): JsonResponse
    {
        $actor = $this->actor($request);

        return $this->json($this->read->detail($actor, $this->team($team), TeamWorkspaceAccess::scopedRequest($request)));
    }

    public function createCandidates(Request $request): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->global($actor, TeamAccess::MANAGE) && $this->access->global($actor, TeamAccess::ADMINS)
            && $this->access->global($actor, TeamAccess::MEMBERS), 403);
        [$search, $page] = $this->searchPage($request);

        return $this->json($this->read->candidates(null, $search, $page));
    }

    public function candidates(Request $request, string $team): JsonResponse
    {
        $actor = $this->actor($request);
        $record = $this->team($team);
        $this->access->authorize($actor, $record, 'manage_members', TeamWorkspaceAccess::scopedRequest($request));
        [$search, $page] = $this->searchPage($request);

        return $this->json($this->read->candidates($record, $search, $page, TeamWorkspaceAccess::scopedRequest($request) || ! $this->access->global($actor, TeamAccess::MEMBERS)));
    }

    public function members(Request $request, string $team): JsonResponse
    {
        $actor = $this->actor($request);
        $record = $this->team($team);
        $this->access->authorize($actor, $record, 'view_members', TeamWorkspaceAccess::scopedRequest($request));
        [$search, $page] = $this->searchPage($request);
        $input = $request->validate(['status' => ['sometimes', 'in:active,inactive,all'], 'role_id' => ['sometimes', 'uuid']]);
        if (isset($input['role_id'])) {
            abort_unless($this->access->canViewRoleOptions($actor, $record, TeamWorkspaceAccess::scopedRequest($request)), 403);
        }

        $allowReset = $this->access->capabilities($actor, $record, TeamWorkspaceAccess::scopedRequest($request))['request_reset_email'] && ! (app()->environment('production') && config('queue.default') === 'sync');
        if ($allowReset) {
            $policy = $this->settings->current();
            $allowReset = $policy['forgot_password_enabled'] && $policy['reset_email_enabled'];
        }

        return $this->json($this->read->memberPage($record, $search, $input['status'] ?? 'all', $page, (int) $actor->getKey(), $allowReset, $input['role_id'] ?? null));
    }

    public function memberInspector(Request $request, string $team, string $membership): JsonResponse
    {
        $actor = $this->actor($request);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        // App Console must not use a scoped membership to discover private teams by id.
        abort_unless($workspace || $this->access->global($actor), 403);
        $record = $this->team($team);
        $this->access->authorize($actor, $record, 'view_members', $workspace);

        return $this->json($this->read->memberInspector($record, $membership));
    }

    public function roleDirectory(Request $request): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless(! TeamWorkspaceAccess::scopedRequest($request) && $this->access->global($actor, TeamAccess::ROLES), 403);
        [$search, $page] = $this->searchPage($request);
        $input = $request->validate(['status' => ['sometimes', 'in:active,archived,all'], 'sort' => ['sometimes', 'in:name'], 'direction' => ['sometimes', 'in:asc,desc']]);
        $result = $this->read->roles(null, $page, $search, $input['status'] ?? 'all', $input['direction'] ?? 'asc');
        $grantable = array_keys(array_filter(PermissionCatalog::availableTeam(), fn (array $entry) => $this->access->global($actor, $entry['delegate'])));
        $result['items'] = array_map(fn ($role) => [
            ...$role,
            'can_manage' => $role['team_active'] && array_diff($role['permissions'], $grantable) === [],
        ], $result['items']);

        return $this->json($result);
    }

    public function roles(Request $request, string $team): JsonResponse
    {
        $actor = $this->actor($request);
        $record = $this->team($team);
        $this->access->authorize($actor, $record, 'view_roles', TeamWorkspaceAccess::scopedRequest($request));
        [$search, $page] = $this->searchPage($request);
        $input = $request->validate(['status' => ['sometimes', 'in:active,archived,all'], 'sort' => ['sometimes', 'in:name'], 'direction' => ['sometimes', 'in:asc,desc']]);
        $result = $this->read->roles($record, $page, $search, $input['status'] ?? 'all', $input['direction'] ?? 'asc');

        return $this->json($this->roleReadResult($actor, $record, $result, TeamWorkspaceAccess::scopedRequest($request)));
    }

    public function showRole(Request $request, string $team, string $role): JsonResponse
    {
        $actor = $this->actor($request);
        $record = $this->team($team);
        $this->access->authorize($actor, $record, 'view_roles');
        $result = $this->roleReadResult($actor, $record, $this->read->roles($record, 1, roleId: $role), false);
        abort_unless(count($result['items']) === 1, 404);

        return $this->json(['team_id' => (string) $record->getKey(), 'team_version' => $record->version, 'role' => $result['items'][0], 'permission_catalog' => $result['permission_catalog']]);
    }

    /** @param array<string,mixed> $result
     * @return array<string,mixed>
     */
    private function roleReadResult(User $actor, Team $record, array $result, bool $workspace): array
    {
        $caps = $this->access->capabilities($actor, $record, $workspace);
        $grantKeys = [
            'can_assign' => $caps['manage_members'] ? $this->access->grantableRoleKeys($actor, $record, TeamAccess::MEMBERS, $workspace) : null,
            'can_invite' => $caps['manage_invitations'] ? $this->access->grantableRoleKeys($actor, $record, TeamAccess::INVITATIONS, $workspace) : null,
            'can_approve' => $caps['manage_requests'] ? $this->access->grantableRoleKeys($actor, $record, TeamAccess::REQUESTS, $workspace) : null,
        ];
        $result['items'] = array_map(function ($role) use ($grantKeys): array {
            foreach ($grantKeys as $key => $keys) {
                $role[$key] = $role['active'] && $keys !== null && array_diff($role['permissions'], $keys) === [];
            }

            return $role;
        }, $result['items']);
        if ($this->access->capabilities($actor, $record, $workspace)['manage_roles']) {
            $result['permission_catalog'] = array_map(fn ($key, $entry) => [
                'key' => $key, 'label_en' => $entry['label_en'], 'label_id' => $entry['label_id'],
                'requires' => $entry['requires'], 'grantable' => $this->access->global($actor, $entry['delegate']),
            ], array_keys(PermissionCatalog::availableTeam()), array_values(PermissionCatalog::availableTeam()));
        } else {
            $result['permission_catalog'] = [];
        }

        return $result;
    }

    public function roleOptions(Request $request, string $team): JsonResponse
    {
        $actor = $this->actor($request);
        $record = $this->team($team);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        $this->access->authorize($actor, $record, 'view_members', $workspace);
        abort_unless($this->access->canViewRoleOptions($actor, $record, $workspace), 403);
        [$search, $page] = $this->searchPage($request);
        $grantKeys = $this->access->capabilities($actor, $record, $workspace)['manage_members']
            ? $this->access->grantableRoleKeys($actor, $record, TeamAccess::MEMBERS, $workspace) : null;

        return $this->json($this->read->roleOptions($record, $search, $page, $grantKeys));
    }

    public function activity(Request $request, string $team): JsonResponse
    {
        return $this->history($request, $team, false);
    }

    public function audit(Request $request, string $team): JsonResponse
    {
        return $this->history($request, $team, true);
    }

    private function history(Request $request, string $team, bool $audit): JsonResponse
    {
        $actor = $this->actor($request);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        abort_unless($workspace || $this->access->global($actor, $audit ? TeamAccess::AUDIT : TeamAccess::ACTIVITY), 403);
        $record = $this->team($team);
        $this->access->authorize($actor, $record, $audit ? 'view_audit' : 'view_activity', $workspace);

        return $this->json($this->read->history($record, $audit, $this->page($request)));
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->global($actor, TeamAccess::MANAGE) && $this->access->global($actor, TeamAccess::MEMBERS) && $this->access->global($actor, TeamAccess::ADMINS), 403);
        $input = $this->validated($request, [
            ...$this->identityRules(),
            'initial_admin_user_id' => ['required', 'string', 'regex:/\A[1-9][0-9]{0,18}\z/'],
            'access_requests_open' => ['sometimes', 'boolean:strict'],
        ]);
        $record = $this->mutation($request, function (User $actor) use ($input): Team {
            abort_unless($this->access->global($actor, TeamAccess::MANAGE) && $this->access->global($actor, TeamAccess::MEMBERS)
                && $this->access->global($actor, TeamAccess::ADMINS), 403);
            $recipient = $this->targetUser($input['initial_admin_user_id']);
            $this->memberships->assertEligible($recipient);
            $record = Team::create(['name' => trim($input['name']), 'description' => trim($input['description'] ?? ''), 'active' => true, 'access_requests_open' => $input['access_requests_open'] ?? false])->refresh();
            $membership = $this->memberships->grantLocked($record, $recipient, [], true);
            $this->requests->supersedeByDirectAssignmentLocked($actor, $recipient->fresh(), $record);
            $this->memberships->recordChangeLocked($record, $actor, 'team.created', (string) $record->getKey(), ['initial_admin_membership_id' => $membership->getKey(), 'access_requests_open' => $record->access_requests_open]);

            return $record;
        });

        return $this->json($this->read->detail($this->actor($request), $record), 201);
    }

    public function update(Request $request, string $team): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->identityRules(), 'access_requests_open' => ['sometimes', 'boolean:strict']]);

        return $this->change($request, $team, $input['version'], 'manage', function (Team $record, User $actor) use ($input): void {
            abort_unless($record->active, 409, 'The team is archived.');
            $next = ['name' => trim($input['name']), 'description' => trim($input['description'] ?? ''), 'access_requests_open' => $input['access_requests_open'] ?? $record->access_requests_open];
            $before = ['name' => $record->name, 'description' => $record->description, 'access_requests_open' => $record->access_requests_open];
            if ($before === $next) {
                return;
            }
            $record->update($next);
            $this->memberships->recordChangeLocked($record, $actor, 'team.updated', (string) $record->getKey(), ['before' => $before, 'after' => $next]);
        });
    }

    public function archive(Request $request, string $team): JsonResponse
    {
        return $this->teamState($request, $team, false);
    }

    public function restore(Request $request, string $team): JsonResponse
    {
        return $this->teamState($request, $team, true);
    }

    private function teamState(Request $request, string $team, bool $active): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->reasonRule()]);

        return $this->change($request, $team, $input['version'], 'manage', function (Team $record, User $actor) use ($input, $active): void {
            abort_if($record->active === $active, 409, 'Team state changed.');
            if ($active) {
                $this->memberships->assertRestorableLocked($record);
            }
            $this->memberships->bumpAffectedUserRevisionsLocked($record);
            $record->update(['active' => $active]);
            if (! $active) {
                app(InvitationService::class)->invalidateTeamLocked($actor, $record);
                app(JoinCodeService::class)->invalidateTeamLocked($record);
            }
            $this->memberships->recordChangeLocked($record, $actor, $active ? 'team.restored' : 'team.archived', (string) $record->getKey(), ['reason' => trim($input['reason'])]);
        });
    }

    public function assign(Request $request, string $team): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->roleIdsRules(), 'user_id' => ['required', 'string', 'regex:/\A[1-9][0-9]{0,18}\z/'], 'team_admin' => ['sometimes', 'boolean:strict'], 'recipient_username' => [TeamWorkspaceAccess::scopedRequest($request) ? 'required' : 'sometimes', 'string', 'max:32', 'regex:'.User::USERNAME_PATTERN]]);

        return $this->change($request, $team, $input['version'], 'manage_members', function (Team $record, User $actor) use ($input, $request): void {
            $admin = $input['team_admin'] ?? false;
            if ($admin) {
                $this->access->authorize($actor, $record, 'manage_admins', TeamWorkspaceAccess::scopedRequest($request));
            }
            $roleIds = $input['role_ids'];
            $keys = $this->memberships->rolePermissions($record, $roleIds);
            $this->access->assertRoleGrant($actor, $record, $keys, workspace: TeamWorkspaceAccess::scopedRequest($request));
            $recipient = $this->targetUser($input['user_id']);
            if (TeamWorkspaceAccess::scopedRequest($request)) {
                abort_unless($recipient->username === $input['recipient_username'], 404);
            }
            $membership = $this->memberships->grantLocked($record, $recipient, $roleIds, $admin);
            $this->memberships->recordChangeLocked($record, $actor, 'member.assigned', (string) $membership->getKey(), ['role_ids' => $roleIds, 'team_admin' => $admin]);
            $this->requests->supersedeByDirectAssignmentLocked($actor, $recipient, $record);
            app(InvitationService::class)->supersedeByDirectAssignmentLocked($actor, $recipient, $record, $roleIds);
        });
    }

    public function updateMember(Request $request, string $team, string $membership): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->roleIdsRules(), 'team_admin' => ['sometimes', 'boolean:strict']]);

        return $this->change($request, $team, $input['version'], 'manage_members', function (Team $record, User $actor) use ($input, $membership, $request): void {
            $member = $this->membership($record, $membership);
            $admin = $input['team_admin'] ?? $member->team_admin;
            if ($admin !== $member->team_admin) {
                $this->access->authorize($actor, $record, 'manage_admins', TeamWorkspaceAccess::scopedRequest($request));
            }
            $roleIds = $input['role_ids'];
            $before = $this->assignedRoles($record, $member);
            // Both removal and addition of grants must be inside the actor's delegation scope.
            $this->access->assertRoleGrant($actor, $record, $this->memberships->rolePermissions($record, $before), workspace: TeamWorkspaceAccess::scopedRequest($request));
            $this->access->assertRoleGrant($actor, $record, $this->memberships->rolePermissions($record, $roleIds), workspace: TeamWorkspaceAccess::scopedRequest($request));
            $this->memberships->updateLocked($record, $member, $roleIds, $admin);
            $this->memberships->recordChangeLocked($record, $actor, 'member.updated', (string) $member->getKey(), ['previous_role_ids' => $before, 'role_ids' => $roleIds, 'team_admin' => $admin]);
        });
    }

    public function removeMember(Request $request, string $team, string $membership): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->reasonRule()]);

        return $this->change($request, $team, $input['version'], 'manage_members', function (Team $record, User $actor) use ($input, $membership, $request): void {
            $member = $this->membership($record, $membership);
            if ($member->team_admin) {
                $this->access->authorize($actor, $record, 'manage_admins', TeamWorkspaceAccess::scopedRequest($request));
            }
            $before = $this->assignedRoles($record, $member);
            $this->access->assertRoleGrant($actor, $record, $this->memberships->rolePermissions($record, $before), workspace: TeamWorkspaceAccess::scopedRequest($request));
            $this->memberships->removeLocked($record, $member);
            $this->memberships->recordChangeLocked($record, $actor, 'member.removed', (string) $member->getKey(), ['role_ids' => $before, 'reason' => trim($input['reason'])]);
        });
    }

    public function storeRole(Request $request, string $team): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->identityRules(), ...$this->permissionRules()]);

        return $this->change($request, $team, $input['version'], 'manage_roles', function (Team $record, User $actor) use ($input): void {
            PermissionCatalog::assertTeamRolePermissions($actor, $input['permissions']);
            $this->ensureRoleName($record, $input['name']);
            $role = TeamRole::create(['team_id' => $record->getKey(), 'name' => trim($input['name']), 'description' => trim($input['description'] ?? ''), 'active' => true]);
            $this->replacePermissions($record, $role, $input['permissions']);
            $this->memberships->recordChangeLocked($record, $actor, 'role.created', (string) $role->getKey(), ['permissions' => $input['permissions']]);
        });
    }

    public function updateRole(Request $request, string $team, string $role): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->identityRules(), ...$this->permissionRules()]);

        return $this->change($request, $team, $input['version'], 'manage_roles', function (Team $record, User $actor) use ($input, $role): void {
            $target = $this->role($record, $role);
            abort_unless($target->active, 409, 'The role is archived.');
            $before = $this->permissions($record, $target);
            PermissionCatalog::assertTeamRolePermissions($actor, $before);
            PermissionCatalog::assertTeamRolePermissions($actor, $input['permissions']);
            $this->ensureRoleName($record, $input['name'], $target);
            $target->update(['name' => trim($input['name']), 'description' => trim($input['description'] ?? '')]);
            $this->advanceRoleVersion($target);
            $this->memberships->bumpAffectedUserRevisionsLocked($record, (string) $target->getKey());
            $this->replacePermissions($record, $target, $input['permissions']);
            $this->memberships->recordChangeLocked($record, $actor, 'role.updated', (string) $target->getKey(), ['previous_permissions' => $before, 'permissions' => $input['permissions']]);
        });
    }

    public function archiveRole(Request $request, string $team, string $role): JsonResponse
    {
        return $this->roleState($request, $team, $role, false);
    }

    public function restoreRole(Request $request, string $team, string $role): JsonResponse
    {
        return $this->roleState($request, $team, $role, true);
    }

    private function roleState(Request $request, string $team, string $role, bool $active): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->reasonRule()]);

        return $this->change($request, $team, $input['version'], 'manage_roles', function (Team $record, User $actor) use ($input, $role, $active): void {
            $target = $this->role($record, $role);
            abort_if($target->active === $active, 409, 'Role state changed.');
            PermissionCatalog::assertTeamRolePermissions($actor, $this->permissions($record, $target));
            if (! $active) {
                $this->memberships->assertRoleArchiveSafeLocked($record, $target);
            }
            $target->update(['active' => $active]);
            $this->advanceRoleVersion($target);
            $detached = 0;
            if (! $active) {
                $this->memberships->bumpAffectedUserRevisionsLocked($record, (string) $target->getKey());
                $detached = DB::table('team_role_assignments')->where('team_id', $record->getKey())->where('team_role_id', $target->getKey())->delete();
            }
            $this->memberships->recordChangeLocked($record, $actor, $active ? 'role.restored' : 'role.archived', (string) $target->getKey(), ['reason' => trim($input['reason']), 'detached_assignments' => $detached]);
        });
    }

    private function actor(Request $request): User
    {
        if (TeamWorkspaceAccess::scopedRequest($request)) {
            return app(TeamWorkspaceAccess::class)->actor($request);
        }
        $this->access->requireMode();
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);

        return $actor;
    }

    /** @param Closure(User):Team $operation */
    private function mutation(Request $request, Closure $operation): Team
    {
        $actor = $this->actor($request);
        $record = DB::transaction(function () use ($request, $actor, $operation): Team {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->actor($request);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');

            return $operation($locked);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $record;
    }

    /** @param Closure(Team,User):void $operation */
    private function change(Request $request, string $team, int $version, string $capability, Closure $operation): JsonResponse
    {
        $actor = $this->actor($request);
        $this->access->authorize($actor, $this->team($team), $capability, TeamWorkspaceAccess::scopedRequest($request));
        $record = $this->mutation($request, function (User $locked) use ($team, $version, $capability, $operation, $request): Team {
            $record = $this->memberships->lockTeam($team);
            $this->access->authorize($locked, $record, $capability, TeamWorkspaceAccess::scopedRequest($request));
            $this->memberships->assertVersion($record, $version);
            $operation($record, $locked);

            return $record->refresh();
        });

        // The action may remove the actor's own scoped visibility. Do not expose
        // a newly unavailable team detail after the committed change.
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        if ((TeamWorkspaceAccess::scopedRequest($request) && ! app(TeamWorkspaceAccess::class)->eligible($actor, (string) $record->getKey()))
            || ! $this->access->capabilities($actor, $record, TeamWorkspaceAccess::scopedRequest($request))['view']) {
            return $this->json(['id' => (string) $record->getKey(), 'version' => $record->version]);
        }

        return $this->json($this->read->detail($actor, $record, TeamWorkspaceAccess::scopedRequest($request)));
    }

    private function team(string $id): Team
    {
        return Team::query()->useWritePdo()->whereKey($id)->firstOrFail();
    }

    private function targetUser(string $id): User
    {
        abort_if(strlen($id) > strlen((string) PHP_INT_MAX) || (strlen($id) === strlen((string) PHP_INT_MAX) && strcmp($id, (string) PHP_INT_MAX) > 0), 422);

        return User::query()->whereKey($id)->lockForUpdate()->firstOrFail();
    }

    private function membership(Team $team, string $id): TeamMembership
    {
        return TeamMembership::query()->where('team_id', $team->getKey())->whereKey($id)->lockForUpdate()->firstOrFail();
    }

    private function role(Team $team, string $id): TeamRole
    {
        return TeamRole::query()->where('team_id', $team->getKey())->whereKey($id)->lockForUpdate()->firstOrFail();
    }

    /** @return list<string> */
    private function assignedRoles(Team $team, TeamMembership $member): array
    {
        return DB::table('team_role_assignments')->where('team_id', $team->getKey())->where('membership_id', $member->getKey())->orderBy('team_role_id')->pluck('team_role_id')->all();
    }

    /** @return list<string> */
    private function permissions(Team $team, TeamRole $role): array
    {
        return DB::table('team_role_permissions')->where('team_id', $team->getKey())->where('team_role_id', $role->getKey())->orderBy('permission_key')->pluck('permission_key')->all();
    }

    /** @param list<string> $permissions */
    private function replacePermissions(Team $team, TeamRole $role, array $permissions): void
    {
        DB::table('team_role_permissions')->where('team_id', $team->getKey())->where('team_role_id', $role->getKey())->delete();
        foreach ($permissions as $permission) {
            DB::table('team_role_permissions')->insert(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'permission_key' => $permission]);
        }
    }

    private function advanceRoleVersion(TeamRole $role): void
    {
        abort_if($role->version >= 9007199254740990 || $role->definition_version >= 9007199254740990, 503, 'Role version unavailable.');
        $role->increment('version', 1, ['definition_version' => $role->definition_version + 1]);
    }

    private function ensureRoleName(Team $team, string $name, ?TeamRole $exclude = null): void
    {
        $query = TeamRole::query()->where('team_id', $team->getKey())->whereRaw('LOWER(name) = ?', [mb_strtolower(trim($name))]);
        if ($exclude !== null) {
            $query->whereKeyNot($exclude->getKey());
        }
        if ($query->exists() || in_array(mb_strtolower(trim($name)), ['team admin', 'super admin'], true)) {
            throw ValidationException::withMessages(['name' => ['Choose a distinct non-protected role name within this team.']]);
        }
    }

    /** @return array<string,list<string>> */
    private function identityRules(): array
    {
        return ['name' => ['required', 'string', 'max:120', 'regex:/\S/u'], 'description' => ['present', 'nullable', 'string', 'max:500']];
    }

    /** @return array<string,list<string>> */
    private function versionRule(): array
    {
        return ['version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990']];
    }

    /** @return array<string,list<string>> */
    private function roleIdsRules(): array
    {
        return ['role_ids' => ['present', 'array', 'list', 'max:20'], 'role_ids.*' => ['required', 'uuid', 'distinct:strict']];
    }

    /** @return array<string,list<string>> */
    private function permissionRules(): array
    {
        return ['permissions' => ['present', 'array', 'list', 'max:20'], 'permissions.*' => ['required', 'string', 'max:120', 'distinct:strict']];
    }

    /** @return array<string,list<string>> */
    private function reasonRule(): array
    {
        return ['reason' => ['required', 'string', 'max:500', 'regex:/\S/u']];
    }

    /** @param array<string,list<string>> $rules
     * @return array<string,mixed>
     */
    private function validated(Request $request, array $rules): array
    {
        $this->actor($request);
        $allowed = array_filter(array_keys($rules), fn ($key) => ! str_contains($key, '.'));
        abort_if(array_diff(array_keys($request->all()), $allowed) !== [], 422);

        return $request->validate($rules);
    }

    /** @return array{string,int} */
    private function searchPage(Request $request): array
    {
        $input = $request->validate(['search' => ['sometimes', 'nullable', 'string', 'max:100'], 'page' => ['sometimes', 'integer', 'min:1', 'max:10000']]);

        return [trim($input['search'] ?? ''), (int) ($input['page'] ?? 1)];
    }

    private function page(Request $request): int
    {
        return (int) ($request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:10000']])['page'] ?? 1);
    }

    /** @param array<string,mixed> $data */
    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store, private');
    }
}
