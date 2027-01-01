<?php

namespace App\Http\Requests\Api\V1\Settings;

use App\Enums\Settings\SettingsArea;
use App\Services\Settings\AppearancePalette;
use App\Services\Settings\ApplicationBranding;
use App\Services\Settings\SupportPhone;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\In;

final class UpdateApplicationSettingsRequest extends SettingsUpdateRequest
{
    protected function area(): SettingsArea
    {
        return SettingsArea::Application;
    }

    /** @return array<string,list<string|\Closure|In>> */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:100', 'not_regex:/[\x00-\x1F\x7F]/'],
            'tagline' => ['present', 'nullable', 'string', 'max:160', 'not_regex:/[\x00-\x1F\x7F]/'],
            'support_email' => ['present', 'nullable', 'email', 'max:255'],
            'support_phone' => ['bail', 'sometimes', 'nullable', 'string', 'max:40', function (string $attribute, mixed $value, \Closure $fail): void {
                if (is_string($value) && SupportPhone::normalize($value) === null) {
                    $fail('Enter an international phone number starting with + and 7 to 15 digits.');
                }
            }],
            'default_locale' => ['required', Rule::in(['en', 'id'])],
            'default_timezone' => ['required', 'string', 'timezone:all', 'max:64'],
            'default_appearance' => ['required', Rule::in(['system', 'light', 'dark'])],
            'locale_locked' => ['required', 'boolean:strict'],
            'timezone_locked' => ['required', 'boolean:strict'],
            'branding_upload_enabled' => ['sometimes', 'boolean:strict'],
            'profile_cover_upload_enabled' => ['sometimes', 'boolean:strict'],
            'palette' => ['sometimes', 'array', function (string $attribute, mixed $value, \Closure $fail): void {
                if (AppearancePalette::normalize($value) === null) {
                    $fail('Choose readable colors for light and dark screens.');
                }
            }],
            'brand_images' => ['sometimes', 'array:logo,artwork'],
            'brand_images.logo' => ['sometimes', 'nullable', 'string', 'max:'.ApplicationBranding::MAX_BASE64],
            'brand_images.artwork' => ['sometimes', 'nullable', 'string', 'max:'.ApplicationBranding::MAX_BASE64],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ];
    }
}
