<?php

namespace App\Services\Settings;

use App\Settings\AuthenticationSettings;
use Illuminate\Validation\Rules\Password;

final class PasswordPolicy
{
    public const MIN_LENGTH = 8;

    public const MAX_LENGTH = 64;

    public const MAX_BYTES = 72;

    /** @return array{password_min_length:int,password_max_bytes:int,password_require_uppercase:bool,password_require_lowercase:bool,password_require_digit:bool,password_require_symbol:bool} */
    public function presentation(): array
    {
        $policy = app(RuntimeSettings::class)->read(AuthenticationSettings::class);

        return ['password_min_length' => $policy->password_min_length, 'password_max_bytes' => self::MAX_BYTES, 'password_require_uppercase' => $policy->password_require_uppercase, 'password_require_lowercase' => $policy->password_require_lowercase, 'password_require_digit' => $policy->password_require_digit, 'password_require_symbol' => $policy->password_require_symbol];
    }

    public function rule(): Password
    {
        $policy = $this->presentation();
        $rules = ['regex:/\A[^\x00]{1,72}\z/'];
        if ($policy['password_require_uppercase']) {
            $rules[] = 'regex:/\p{Lu}/u';
        }
        if ($policy['password_require_lowercase']) {
            $rules[] = 'regex:/\p{Ll}/u';
        }
        if ($policy['password_require_digit']) {
            $rules[] = 'regex:/\p{Nd}/u';
        }
        if ($policy['password_require_symbol']) {
            $rules[] = 'regex:/[\p{P}\p{S}]/u';
        }

        return Password::min($policy['password_min_length'])->rules($rules);
    }
}
