<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Settings\SettingsArea;
use App\Http\Requests\Api\V1\Settings\UpdateApplicationSettingsRequest;
use App\Services\Settings\ApplicationBranding;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\SettingsMutation;
use App\Support\PortalUrl;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;

final class ApplicationSettingsController
{
    public function __construct(private readonly SettingsMutation $mutation, private readonly ApplicationSettings $settings, private readonly ApplicationBranding $branding) {}

    public function descriptor(): JsonResponse
    {
        // Public allowlist only; not the admin audit or mutation endpoint.
        return response()->json(Arr::only($this->settings->current(), ['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'locale_locked', 'timezone_locked', 'version', 'brand', 'palette']))->withHeaders([
            'Cache-Control' => 'no-store, private',
            'X-Portal-Url-Prefix' => PortalUrl::header(),
        ]);
    }

    public function brandImage(Request $request, string $kind): Response
    {
        $revision = $request->query('revision');
        abort_unless(is_string($revision), 404);
        $asset = $this->branding->image($kind, $revision);

        return response($asset['bytes'], 200, [
            'Content-Type' => $asset['mime'],
            'Cache-Control' => 'no-store, private',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline',
        ]);
    }

    public function show(Request $request): JsonResponse
    {
        $this->mutation->authorize($request, SettingsArea::Application, manage: false);

        return response()->json($this->settings->current());
    }

    public function update(UpdateApplicationSettingsRequest $request): JsonResponse
    {
        $actor = $request->actor();
        $validated = $request->validated();
        $current = $this->mutation->commit($request, $actor, SettingsArea::Application, $validated);

        return response()->json($current);
    }
}
