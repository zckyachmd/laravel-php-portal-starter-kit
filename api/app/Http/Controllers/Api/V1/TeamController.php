<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Teams\AssignTeamMember;
use App\Actions\Teams\ChangeTeamState;
use App\Actions\Teams\CreateTeam;
use App\Actions\Teams\RemoveTeamMember;
use App\Actions\Teams\UpdateTeamMember;
use App\Actions\Teams\UpdateTeamMetadata;
use App\Http\Requests\Api\V1\TeamDirectoryRequest;
use App\Http\Requests\Api\V1\TeamMembersRequest;
use App\Http\Requests\Api\V1\TeamRoleListRequest;
use App\Http\Requests\Api\V1\TeamRoleStateRequest;
use App\Http\Requests\Api\V1\TeamRoleWriteRequest;
use App\Http\Requests\Api\V1\UpdateTeamRequest;
use App\Models\Team;
use App\Models\User;
use App\Queries\Teams\TeamReadModel;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Modules\LucideIcons;
use App\Services\Settings\AccessSettings;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Services\Teams\TeamRoleService;
use App\Services\Teams\TeamWorkspaceAccess;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class TeamController
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly TeamAccess $access,
        private readonly TeamMembershipService $memberships,
        private readonly TeamRoleService $teamRoles,
        private readonly TeamReadModel $read,
        private readonly AccessSettings $settings,
    ) {}

    public function index(TeamDirectoryRequest $request): JsonResponse
    {
        $input = $request->validated();

        return $this->json($this->read->directory(trim($input['search'] ?? ''), $input['status'] ?? 'all', $input['sort'] ?? 'name', $input['direction'] ?? 'asc', (int) ($input['page'] ?? 1)));
    }

    public function show(Request $request, string $team): JsonResponse
    {
        $actor = $this->actor($request);

        return $this->json($this->read->detail($actor, $this->team($team), TeamWorkspaceAccess::scopedRequest($request)));
    }

    public function members(TeamMembersRequest $request): JsonResponse
    {
        $actor = $request->actor();
        $record = $request->team();
        $input = $request->filters();

        $allowReset = $this->access->capabilities($actor, $record, TeamWorkspaceAccess::scopedRequest($request))['request_reset_email'] && ! (app()->environment('production') && config('queue.default') === 'sync');
        if ($allowReset) {
            $policy = $this->settings->current();
            $allowReset = $policy['forgot_password_enabled'] && $policy['reset_email_enabled'];
        }

        return $this->json($this->read->memberPage($record, trim($input['search'] ?? ''), $input['status'] ?? 'all', (int) ($input['page'] ?? 1), (string) $actor->getKey(), $allowReset, $input['role_id'] ?? null));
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

    public function roleDirectory(TeamRoleListRequest $request): JsonResponse
    {
        $input = $request->filters();
        $result = $this->read->roles(null, (int) ($input['page'] ?? 1), trim($input['search'] ?? ''), $input['status'] ?? 'all', $input['direction'] ?? 'asc');

        return $this->json($this->read->globalRoleReadResult($request->actor(), $result));
    }

    public function roles(TeamRoleListRequest $request): JsonResponse
    {
        $record = $request->team();
        $input = $request->filters();
        $result = $this->read->roles($record, (int) ($input['page'] ?? 1), trim($input['search'] ?? ''), $input['status'] ?? 'all', $input['direction'] ?? 'asc');

        return $this->json($this->read->roleReadResult($request->actor(), $record, $result, TeamWorkspaceAccess::scopedRequest($request)));
    }

    public function showRole(Request $request, string $team, string $role): JsonResponse
    {
        $actor = $this->actor($request);
        $record = $this->team($team);
        $this->access->authorize($actor, $record, 'view_roles');
        $result = $this->read->roleReadResult($actor, $record, $this->read->roles($record, 1, roleId: $role), false);
        abort_unless(count($result['items']) === 1, 404);

        return $this->json(['team_id' => (string) $record->getKey(), 'team_version' => $record->version, 'role' => $result['items'][0], 'permission_catalog' => $result['permission_catalog']]);
    }

    public function store(Request $request, CreateTeam $action): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->global($actor, TeamAccess::MANAGE) && $this->access->global($actor, TeamAccess::MEMBERS) && $this->access->global($actor, TeamAccess::ADMINS), 403);
        $input = $this->validated($request, [
            ...$this->identityRules(),
            'icon' => ['sometimes', 'nullable', 'string', 'max:100', Rule::in(LucideIcons::KEYS)],
            'initial_admin_user_id' => ['required', 'string', 'uuid:7'],
            'access_requests_open' => ['sometimes', 'boolean:strict'],
        ]);
        $record = $this->mutation($request, function (User $actor) use ($action, $input): Team {
            return $action->execute($actor, $input);
        });

        return $this->json($this->read->detail($this->actor($request), $record), 201);
    }

    public function update(UpdateTeamRequest $request, string $team, UpdateTeamMetadata $action): JsonResponse
    {
        $input = $request->validated();

        return $this->change($request, $team, $input['version'], 'manage', function (Team $record, User $actor) use ($action, $input): void {
            $action->execute($record, $actor, $input);
        });
    }

    public function archive(Request $request, string $team, ChangeTeamState $action): JsonResponse
    {
        return $this->teamState($request, $team, false, $action);
    }

    public function restore(Request $request, string $team, ChangeTeamState $action): JsonResponse
    {
        return $this->teamState($request, $team, true, $action);
    }

    private function teamState(Request $request, string $team, bool $active, ChangeTeamState $action): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->reasonRule()]);

        return $this->change($request, $team, $input['version'], 'manage', function (Team $record, User $actor) use ($action, $input, $active): void {
            $action->execute($record, $actor, $active, $input);
        });
    }

    public function assign(Request $request, string $team, AssignTeamMember $action): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->roleIdsRules(), 'user_id' => ['required', 'string', 'uuid:7'], 'team_admin' => ['sometimes', 'boolean:strict'], 'recipient_username' => [TeamWorkspaceAccess::scopedRequest($request) ? 'required' : 'sometimes', 'string', 'max:32', 'regex:'.User::USERNAME_PATTERN]]);

        return $this->change($request, $team, $input['version'], 'manage_members', function (Team $record, User $actor) use ($action, $input, $request): void {
            $action->execute($record, $actor, $request, $input);
        });
    }

    public function updateMember(Request $request, string $team, string $membership, UpdateTeamMember $action): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->roleIdsRules(), 'team_admin' => ['sometimes', 'boolean:strict']]);

        return $this->change($request, $team, $input['version'], 'manage_members', function (Team $record, User $actor) use ($action, $input, $membership, $request): void {
            $action->execute($record, $actor, $request, $membership, $input);
        });
    }

    public function removeMember(Request $request, string $team, string $membership, RemoveTeamMember $action): JsonResponse
    {
        $input = $this->validated($request, [...$this->versionRule(), ...$this->reasonRule()]);

        return $this->change($request, $team, $input['version'], 'manage_members', function (Team $record, User $actor) use ($action, $input, $membership, $request): void {
            $action->execute($record, $actor, $request, $membership, $input);
        });
    }

    public function storeRole(TeamRoleWriteRequest $request, string $team): JsonResponse
    {
        /** @var array{version:int,name:string,description:?string,permissions:list<string>} $input */
        $input = $request->validated();

        return $this->change($request, $team, $input['version'], 'manage_roles', function (Team $record, User $actor) use ($input): void {
            $this->teamRoles->createLocked($record, $actor, $input);
        });
    }

    public function updateRole(TeamRoleWriteRequest $request, string $team, string $role): JsonResponse
    {
        /** @var array{version:int,name:string,description:?string,permissions:list<string>} $input */
        $input = $request->validated();

        return $this->change($request, $team, $input['version'], 'manage_roles', function (Team $record, User $actor) use ($input, $role): void {
            $this->teamRoles->updateLocked($record, $actor, $role, $input);
        });
    }

    public function archiveRole(TeamRoleStateRequest $request, string $team, string $role): JsonResponse
    {
        return $this->roleState($request, $team, $role, false);
    }

    public function restoreRole(TeamRoleStateRequest $request, string $team, string $role): JsonResponse
    {
        return $this->roleState($request, $team, $role, true);
    }

    private function roleState(TeamRoleStateRequest $request, string $team, string $role, bool $active): JsonResponse
    {
        /** @var array{version:int,reason:string} $input */
        $input = $request->validated();

        return $this->change($request, $team, $input['version'], 'manage_roles', function (Team $record, User $actor) use ($input, $role, $active): void {
            $this->teamRoles->setActiveLocked($record, $actor, $role, $active, $input['reason']);
        });
    }

    private function actor(Request $request): User
    {
        return $this->access->actor($request);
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

    /** @param array<string,mixed> $data */
    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store, private');
    }
}
