<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\PortalSession;
use App\Models\User;
use App\Services\Settings\OperationsPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class OperationsSettingsController
{
    public function __construct(private readonly PortalSession $portal, private readonly OperationsPolicy $policy) {}

    public function show(Request $request): JsonResponse
    {
        $this->authorize($request, false);

        return response()->json($this->policy->current());
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $this->authorize($request, true);
        $validated = $request->validate([
            'analytics_enabled' => ['required', 'boolean:strict'],
            'analytics_retention_days' => ['required', 'integer:strict', 'min:1', 'max:90'],
            'activity_visibility_days' => ['required', 'integer:strict', 'min:1', 'max:90'],
            'audit_visibility_days' => ['required', 'integer:strict', 'min:1', 'max:365'],
            'exports_enabled' => ['required', 'boolean:strict'],
            'export_expiry_hours' => ['required', 'integer:strict', 'min:1', 'max:24'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ]);
        $current = DB::transaction(function () use ($request, $actor, $validated): array {
            AccessMutationLock::acquire();
            $locked = User::query()->whereKey($actor->getKey())->lockForUpdate()->firstOrFail();
            $actor->refresh();
            $actor->unsetRelations();
            $this->authorize($request, true);
            abort_unless(hash_equals($this->portal->credentialFingerprint($locked), (string) $request->session()->get('portal.credential_proof')), 403);
            $confirmed = $request->session()->get('auth.password_confirmed_at');
            $now = now()->timestamp;
            abort_unless(is_int($confirmed) && $confirmed <= $now && $now - $confirmed < 300, 423, 'Fresh identity verification is required.');
            $version = $validated['version'];
            unset($validated['version']);

            return $this->policy->change($locked, $version, $validated);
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
        abort_unless(in_array(OperationsPolicy::VIEW, $capabilities, true) && (! $manage || in_array(OperationsPolicy::MANAGE, $capabilities, true)), 403);

        return $user;
    }
}
