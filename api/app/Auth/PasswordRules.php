<?php

namespace App\Auth;

use Illuminate\Validation\Rules\Password;

final class PasswordRules
{
    /** @return list<string|Password> */
    public static function newPassword(): array
    {
        return ['required', 'string', Password::defaults(), 'confirmed'];
    }
}
