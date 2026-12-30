<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Access\RegistrationDefaultAccess;
use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

final class RegistrationDefaultAccessController
{
    public function __construct(private readonly PortalSession $portal, private readonly RegistrationDefaultAccess $policy) {}

    private function viewer(Request $request): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        abort_unless(in_array(AccessSettings::VIEW, $this->portal->grantedCapabilities($actor), true), 403);

        return $actor;
    }

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->policy->presentation($this->viewer($request)));
    }

    public function targets(Request $request): JsonResponse
    {
        $actor = $this->viewer($request);
        abort_unless($this->policy->canManage($actor), 403);
        $input = $request->validate(['team_id' => ['nullable', 'uuid'], 'q' => ['nullable', 'string', 'max:100']]);

        return response()->json($this->policy->targets($actor, $input['team_id'] ?? null, $input['q'] ?? ''));
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $this->viewer($request);
        abort_unless($this->policy->canManage($actor), 403);
        $input = $request->validate([
            'enabled' => ['required', 'boolean:strict'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'team_id' => ['present', 'nullable', 'uuid'],
            'role_ids' => ['present', 'array', 'list', 'max:10'],
            'role_ids.*' => ['required', 'string', 'max:36', 'distinct:strict'],
        ]);
        abort_unless(count(array_diff(array_keys($request->all()), ['enabled', 'version', 'team_id', 'role_ids'])) === 0, 422);
        $current = DB::transaction(function () use ($request, $actor, $input): array {
            AccessMutationLock::acquire();
            $locked = User::query()->useWritePdo()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($this->portal->validCredentialSession($request, $locked), 403);
            Auth::guard('web')->setUser($locked);
            $this->viewer($request);
            abort_unless($this->policy->canManage($locked), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
            $this->policy->change($locked, $input['enabled'], $input['team_id'], $input['role_ids'], $input['version']);

            return $this->policy->presentation($locked);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return response()->json($current);
    }

    public function activate(Request $request): Response
    {
        abort_unless($request->all() === [], 422);
        $this->policy->activate($request);

        return response()->noContent();
    }
}
