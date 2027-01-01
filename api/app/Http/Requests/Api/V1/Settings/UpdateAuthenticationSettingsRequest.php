<?php

namespace App\Http\Requests\Api\V1\Settings;

use App\Enums\Settings\SettingsArea;
use App\Services\Settings\PasswordPolicy;

final class UpdateAuthenticationSettingsRequest extends SettingsUpdateRequest
{
    protected function area(): SettingsArea
    {
        return SettingsArea::Authentication;
    }

    /** @return array<string,list<string>> */
    public function rules(): array
    {
        return [
            'password_expiry_days' => ['sometimes', 'nullable', 'integer:strict', 'min:1', 'max:36500'],
            'allow_username_edit' => ['sometimes', 'boolean:strict'],
            'username_pattern' => ['sometimes', 'in:standard,alphanumeric,underscore,hyphen,custom'],
            'username_min_length' => ['sometimes', 'integer:strict', 'min:3', 'max:32'],
            'username_max_length' => ['sometimes', 'integer:strict', 'min:3', 'max:32'],
            'username_allowed_separators' => ['sometimes', 'array', 'list', 'max:3'],
            'username_allowed_separators.*' => ['required', 'distinct:strict', 'in:dot,underscore,hyphen'],
            'password_min_length' => ['sometimes', 'integer:strict', 'min:'.PasswordPolicy::MIN_LENGTH, 'max:'.PasswordPolicy::MAX_LENGTH],
            'password_require_uppercase' => ['sometimes', 'boolean:strict'],
            'password_require_lowercase' => ['sometimes', 'boolean:strict'],
            'password_require_digit' => ['sometimes', 'boolean:strict'],
            'password_require_symbol' => ['sometimes', 'boolean:strict'],
            'allow_username_sign_in' => ['sometimes', 'boolean:strict'],
            'passkeys_enabled' => ['sometimes', 'boolean:strict'],
            'force_mfa' => ['required', 'boolean:strict'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'rules' => ['sometimes', 'array', 'list', 'max:100'],
            'rules.*' => ['required', 'array:kind,app_role_id,team_id,team_role_id'],
            'rules.*.kind' => ['required', 'in:app_role,team,team_role'],
            'rules.*.app_role_id' => ['present', 'nullable', 'string', 'regex:/\A[1-9][0-9]{0,18}\z/'],
            'rules.*.team_id' => ['present', 'nullable', 'uuid'],
            'rules.*.team_role_id' => ['present', 'nullable', 'uuid'],
        ];
    }
}
