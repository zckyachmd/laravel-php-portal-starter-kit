<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Settings\SettingsArea;
use App\Http\Requests\Api\V1\Settings\UpdateAccessSettingsRequest;
use App\Services\Settings\AccessSettings;
use App\Services\Settings\SettingsMutation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AccessSettingsController
{
    public function __construct(private readonly SettingsMutation $mutation, private readonly AccessSettings $settings) {}

    public function show(Request $request): JsonResponse
    {
        $this->mutation->authorize($request, SettingsArea::Access, manage: false);

        return response()->json($this->settings->presentation());
    }

    public function update(UpdateAccessSettingsRequest $request): JsonResponse
    {
        $actor = $request->actor();
        $validated = $request->validated();
        $current = $this->mutation->commit($request, $actor, SettingsArea::Access, $validated);

        return response()->json($current);
    }
}
