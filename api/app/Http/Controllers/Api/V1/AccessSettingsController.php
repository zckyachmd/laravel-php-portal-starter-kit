<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessMutationLock;
use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class AccessSettingsController
{
    public function __construct(private readonly PortalSession $portal, private readonly AccessSettings $settings) {}

    public function show(Request $request): JsonResponse
    {
        $this->authorize($request, manage: false);

        return response()->json($this->settings->presentation());
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $this->authorize($request, manage: true);
        $validated = $request->validate([
            'registration_enabled' => ['required', 'boolean:strict'],
            'forgot_password_enabled' => ['required', 'boolean:strict'],
            'reset_email_enabled' => ['required', 'boolean:strict'],
            'invitation_enabled' => ['sometimes', 'required', 'boolean:strict'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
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

            return $this->settings->change($locked, $validated['registration_enabled'], $validated['forgot_password_enabled'], $validated['reset_email_enabled'], $validated['version'], $validated['invitation_enabled'] ?? null);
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
        abort_unless(in_array(AccessSettings::VIEW, $capabilities, true)
            && (! $manage || in_array(AccessSettings::MANAGE, $capabilities, true)), 403);

        return $user;
    }
}
