<?php

namespace App\Http\Requests\Api\V1\Settings;

use App\Enums\Settings\SettingsArea;

final class UpdateAccessSettingsRequest extends SettingsUpdateRequest
{
    protected function area(): SettingsArea
    {
        return SettingsArea::Access;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'registration_enabled' => ['required', 'boolean:strict'],
            'forgot_password_enabled' => ['required', 'boolean:strict'],
            'reset_email_enabled' => ['required', 'boolean:strict'],
            'invitation_enabled' => ['sometimes', 'required', 'boolean:strict'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
        ];
    }
}
