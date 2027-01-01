<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Settings\SettingsArea;
use App\Http\Requests\Api\V1\Settings\UpdateAuthenticationSettingsRequest;
use App\Services\Settings\AuthenticationSettings;
use App\Services\Settings\SettingsMutation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class AuthenticationSettingsController
{
    public function __construct(private readonly SettingsMutation $mutation, private readonly AuthenticationSettings $settings) {}

    public function show(Request $request): JsonResponse
    {
        $this->mutation->authorize($request, SettingsArea::Authentication, manage: false);

        return response()->json(DB::transaction(fn (): array => $this->settings->presentation(lock: true)));
    }

    public function update(UpdateAuthenticationSettingsRequest $request): JsonResponse
    {
        $actor = $request->actor();
        $validated = $request->validated();
        $current = $this->mutation->commit($request, $actor, SettingsArea::Authentication, $validated);

        return response()->json($current);
    }
}
