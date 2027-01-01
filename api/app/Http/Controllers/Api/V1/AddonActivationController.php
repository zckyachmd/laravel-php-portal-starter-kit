<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Modules\AddonKey;
use App\Services\Auth\PortalSession;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Modules\ModuleRegistry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** One activation HTTP surface for Modules and every add-on settings page. */
final class AddonActivationController
{
    public function __construct(private readonly PortalSession $portal, private readonly AddonPolicy $policy) {}

    public function index(Request $request): JsonResponse
    {
        $actor = $this->portal->user();
        abort_unless($actor !== null && $this->portal->state($request) === 'authenticated', 403);
        abort_unless(in_array(ModuleRegistry::VIEW, $this->portal->grantedCapabilities($actor), true), 403);
        $addons = [];
        foreach (AddonKey::cases() as $key) {
            $descriptor = $this->policy->descriptor($actor, $key);
            if ($descriptor !== null) {
                $addons[] = $descriptor;
            }
        }

        return response()->json(['addons' => $addons]);
    }

    public function review(Request $request, string $addon): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['enabled', 'policy_version']) !== [], 422);
        $data = $request->validate([
            'enabled' => ['required', 'boolean:strict'],
            'policy_version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ]);

        return response()->json($this->policy->review($request, AddonKey::from($addon), $data['enabled'], $data['policy_version']));
    }

    public function commit(Request $request, string $addon): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['enabled', 'policy_version', 'review_token']) !== [], 422);
        $data = $request->validate([
            'enabled' => ['required', 'boolean:strict'],
            'policy_version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'review_token' => ['required', 'string', 'size:64', 'regex:/\A[A-Za-z0-9]{64}\z/D'],
        ]);

        return response()->json($this->policy->commit($request, AddonKey::from($addon), $data['enabled'], $data['policy_version'], $data['review_token']));
    }
}
