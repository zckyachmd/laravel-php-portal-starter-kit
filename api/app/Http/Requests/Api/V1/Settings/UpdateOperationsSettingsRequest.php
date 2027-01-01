<?php

namespace App\Http\Requests\Api\V1\Settings;

use App\Enums\Settings\SettingsArea;

final class UpdateOperationsSettingsRequest extends SettingsUpdateRequest
{
    protected function area(): SettingsArea
    {
        return SettingsArea::Operations;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'analytics_enabled' => ['required', 'boolean:strict'],
            'analytics_retention_days' => ['required', 'integer:strict', 'min:1', 'max:90'],
            'activity_visibility_days' => ['required', 'integer:strict', 'min:1', 'max:90'],
            'audit_visibility_days' => ['required', 'integer:strict', 'min:1', 'max:365'],
            'exports_enabled' => ['required', 'boolean:strict'],
            'export_expiry_hours' => ['required', 'integer:strict', 'min:1', 'max:24'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ];
    }
}
