<?php

namespace App\Http\Controllers\Api\V1;

use App\Services\Announcements\AnnouncementSettingsPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AnnouncementSettingsController
{
    public function __construct(private readonly AnnouncementSettingsPolicy $settings) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->settings->current($request));
    }

    public function review(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules());

        return response()->json($this->settings->review($request, $data['version'], $data['default_expiry_days'], $data['archive_retention_days'], $data['push_enabled'] ?? null, $data['email_enabled'] ?? null));
    }

    public function commit(Request $request): JsonResponse
    {
        $data = $request->validate([...$this->rules(), 'review_token' => ['required', 'string', 'size:64']]);

        return response()->json($this->settings->commit($request, $data['version'], $data['default_expiry_days'], $data['archive_retention_days'], $data['review_token'], $data['push_enabled'] ?? null, $data['email_enabled'] ?? null));
    }

    /** @return array<string,list<string>> */
    private function rules(): array
    {
        return [
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'default_expiry_days' => ['required', 'integer:strict', 'min:1', 'max:365'],
            'archive_retention_days' => ['required', 'integer:strict', 'min:30', 'max:365'],
            'enabled' => ['prohibited'], 'push_enabled' => ['sometimes', 'boolean:strict'], 'email_enabled' => ['sometimes', 'boolean:strict'],
        ];
    }
}
