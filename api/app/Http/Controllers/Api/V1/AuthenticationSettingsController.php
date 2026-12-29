<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\AuthenticationSettings;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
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
            'password_expiry_days' => ['sometimes', 'nullable', 'integer:strict', 'min:1', 'max:36500'],
            'allow_username_edit' => ['sometimes', 'boolean:strict'],
            'username_pattern' => ['sometimes', 'in:standard,alphanumeric,underscore,hyphen,custom'],
            'username_min_length' => ['sometimes', 'integer:strict', 'min:3', 'max:32'],
            'username_max_length' => ['sometimes', 'integer:strict', 'min:3', 'max:32'],
            'username_allowed_separators' => ['sometimes', 'array', 'list', 'max:3'],
            'username_allowed_separators.*' => ['required', 'distinct:strict', 'in:dot,underscore,hyphen'],
            'password_min_length' => ['sometimes', 'integer:strict', 'min:12', 'max:64'],
            'password_require_uppercase' => ['sometimes', 'boolean:strict'],
            'password_require_lowercase' => ['sometimes', 'boolean:strict'],
            'password_require_digit' => ['sometimes', 'boolean:strict'],
            'password_require_symbol' => ['sometimes', 'boolean:strict'],
            'allow_username_sign_in' => ['sometimes', 'boolean:strict'],
            'passkeys_enabled' => ['sometimes', 'boolean:strict'],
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

            return $this->settings->change($locked, $validated['force_mfa'], (int) $validated['version'], $validated['rules'] ?? null, Arr::only($validated, ['password_expiry_days', 'passkeys_enabled', 'allow_username_sign_in', 'allow_username_edit', 'username_pattern', 'username_min_length', 'username_max_length', 'username_allowed_separators', 'password_min_length', 'password_require_uppercase', 'password_require_lowercase', 'password_require_digit', 'password_require_symbol']));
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
