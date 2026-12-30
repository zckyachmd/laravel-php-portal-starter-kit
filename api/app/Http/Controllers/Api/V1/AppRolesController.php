<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Access\AppRoleDirectory;
use App\Access\PermissionCatalog;
use App\Auth\PortalSession;
use App\Models\User;
use App\Queries\Roles\AppRoleQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class AppRolesController
{
    public function __construct(private readonly PortalSession $portal, private readonly AppRoleDirectory $roles, private readonly AppRoleQuery $read) {}

    public function index(Request $request): JsonResponse
    {
        $actor = $this->authorize($request);
        $input = $request->validate([
            'status' => ['sometimes', Rule::in(['all', 'active', 'archived'])],
            'search' => ['sometimes', 'nullable', 'string', 'max:120'],
            'sort' => ['sometimes', Rule::in(['name', 'assigned_users'])],
            'direction' => ['sometimes', Rule::in(['asc', 'desc'])],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000000'],
        ]);
        $capabilities = $this->portal->grantedCapabilities($actor);

        return response()->json([...$this->read->list($input['status'] ?? 'active', trim($input['search'] ?? ''), $input['sort'] ?? 'name', $input['direction'] ?? 'asc', (int) ($input['page'] ?? 1)), 'permission_groups' => PermissionCatalog::groups($actor), 'can_manage' => in_array('roles.manage', $capabilities, true), 'can_view_assignments' => in_array('users.view', $capabilities, true)]);
    }

    public function show(Request $request, string $role): JsonResponse
    {
        $this->authorize($request);

        return response()->json($this->read->show($role));
    }

    public function assignments(Request $request, string $role): JsonResponse
    {
        $actor = $this->authorize($request);
        abort_unless(in_array('users.view', $this->portal->grantedCapabilities($actor), true), 403);
        $input = $request->validate(['search' => ['sometimes', 'nullable', 'string', 'max:120'], 'page' => ['sometimes', 'integer', 'min:1', 'max:1000000']]);

        return response()->json($this->read->assignments($role, trim($input['search'] ?? ''), (int) ($input['page'] ?? 1)));
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $this->authorize($request, true);
        $input = $this->input($request, false);
        $role = $this->mutate($request, $actor, fn (User $locked): array => $this->roles->create($locked, $input['name'], $input['description'], $input['permissions']));

        return response()->json($role, 201);
    }

    public function update(Request $request, string $role): JsonResponse
    {
        $actor = $this->authorize($request, true);
        $input = $this->input($request, true);
        $updated = $this->mutate($request, $actor, fn (User $locked): array => $this->roles->update($locked, $role, $input['version'], $input['name'], $input['description'], $input['permissions']));

        return response()->json($updated);
    }

    public function archive(Request $request, string $role): JsonResponse
    {
        $actor = $this->authorize($request, true);
        $version = $this->version($request);

        return response()->json($this->mutate($request, $actor, fn (User $locked): array => $this->roles->archive($locked, $role, $version)));
    }

    public function restore(Request $request, string $role): JsonResponse
    {
        $actor = $this->authorize($request, true);
        $version = $this->version($request);

        return response()->json($this->mutate($request, $actor, fn (User $locked): array => $this->roles->restore($locked, $role, $version)));
    }

    /** @return array{name:string,description:?string,permissions:list<string>,version:int} */
    private function input(Request $request, bool $update): array
    {
        if (array_diff(array_keys($request->all()), $update ? ['name', 'description', 'permissions', 'version'] : ['name', 'description', 'permissions']) !== []) {
            throw ValidationException::withMessages(['role' => ['Only role name, description and permissions can be changed.']]);
        }
        $input = $request->validate([
            'name' => ['required', 'string', 'max:80', 'not_regex:/[\x00-\x1f\x7f]/u'],
            'description' => ['present', 'nullable', 'string', 'max:400', 'not_regex:/[\x00-\x1f\x7f]/u'],
            'permissions' => ['required', 'array', 'list', 'min:1', 'max:100'],
            'permissions.*' => ['required', 'string', 'max:120', 'distinct:strict'],
            'version' => [$update ? 'required' : 'prohibited', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ]);

        return ['name' => trim($input['name']), 'description' => filled($input['description']) ? trim($input['description']) : null, 'permissions' => $input['permissions'], 'version' => $input['version'] ?? 1];
    }

    private function version(Request $request): int
    {
        if (array_diff(array_keys($request->all()), ['version']) !== []) {
            throw ValidationException::withMessages(['role' => ['Only the current role version is accepted.']]);
        }

        return $request->validate(['version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990']])['version'];
    }

    /** @param callable(User):array<string,mixed> $action
     * @return array<string,mixed>
     */
    private function mutate(Request $request, User $actor, callable $action): array
    {
        $result = DB::transaction(function () use ($request, $actor, $action): array {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->authorize($request, true);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');

            return $action($locked);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    private function authorize(Request $request, bool $manage = false): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        $capabilities = $this->portal->grantedCapabilities($actor);
        abort_unless(in_array('roles.view', $capabilities, true) && (! $manage || in_array('roles.manage', $capabilities, true)), 403);

        return $actor;
    }
}
