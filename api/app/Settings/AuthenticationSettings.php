<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class AuthenticationSettings extends Settings
{
    public bool $force_mfa;

    public bool $allow_username_sign_in;

    public bool $allow_username_edit;

    public string $username_pattern;

    public int $username_min_length;

    public int $username_max_length;

    /** @var list<string> */
    public array $username_allowed_separators;

    public int $password_min_length;

    public bool $password_require_uppercase;

    public bool $password_require_lowercase;

    public bool $password_require_digit;

    public bool $password_require_symbol;

    public ?int $password_expiry_days;

    public bool $passkeys_enabled;

    public bool $forgot_password_enabled;

    public bool $reset_email_enabled;

    public static function group(): string
    {
        return 'authentication';
    }
}
