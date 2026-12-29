<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\AuthenticationSettings;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class AuthenticationSettingsController
{
    public function __construct(private readonly PortalSession $portal, private readonly AuthenticationSettings $settings) {}

    public function show(Request $request): JsonResponse
    {
        $this->authorize($request, manage: false);

        return response()->json(DB::transaction(fn (): array => $this->settings->presentation(lock: true)));
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $this->authorize($request, manage: true);
        $validated = $request->validate([
            'force_mfa' => ['required', 'boolean:strict'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'rules' => ['sometimes', 'array', 'list', 'max:100'],
            'rules.*' => ['required', 'array:kind,app_role_id,team_id,team_role_id'],
            'rules.*.kind' => ['required', 'in:app_role,team,team_role'],
            'rules.*.app_role_id' => ['present', 'nullable', 'string', 'regex:/\A[1-9][0-9]{0,18}\z/'],
            'rules.*.team_id' => ['present', 'nullable', 'uuid'],
            'rules.*.team_role_id' => ['present', 'nullable', 'uuid'],
        ]);
        $current = DB::transaction(function () use ($request, $actor, $validated): array {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->authorize($request, manage: true);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');

            return $this->settings->change($locked, $validated['force_mfa'], (int) $validated['version'], $validated['rules'] ?? null);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return response()->json($current);
    }

    private function authorize(Request $request, bool $manage): User
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $user = $this->portal->user();
        abort_unless($user !== null, 401);
        $capabilities = $this->portal->grantedCapabilities($user);
        abort_unless(in_array(AuthenticationSettings::VIEW, $capabilities, true)
            && (! $manage || in_array(AuthenticationSettings::MANAGE, $capabilities, true)), 403);

        return $user;
    }
}
