<?php

namespace App\Services\Auth;

use App\Services\Settings\PasswordPolicy;
use Illuminate\Validation\Rules\Password;

final class PasswordRules
{
    /** @return list<string|Password> */
    public static function newPassword(): array
    {
        return ['required', 'string', app(PasswordPolicy::class)->rule(), 'confirmed'];
    }
}
