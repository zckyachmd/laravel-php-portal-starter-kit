<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Settings\SettingsArea;
use App\Http\Requests\Api\V1\Settings\UpdateOperationsSettingsRequest;
use App\Services\Settings\OperationsPolicy;
use App\Services\Settings\SettingsMutation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OperationsSettingsController
{
    public function __construct(private readonly SettingsMutation $mutation, private readonly OperationsPolicy $policy) {}

    public function show(Request $request): JsonResponse
    {
        $this->mutation->authorize($request, SettingsArea::Operations, manage: false);

        return response()->json($this->policy->current());
    }

    public function update(UpdateOperationsSettingsRequest $request): JsonResponse
    {
        $actor = $request->actor();
        $validated = $request->validated();
        $current = $this->mutation->commit($request, $actor, SettingsArea::Operations, $validated);

        return response()->json($current);
    }
}
