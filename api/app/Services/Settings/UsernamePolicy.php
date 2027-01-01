<?php

namespace App\Services\Settings;

use App\Settings\AuthenticationSettings;
use Illuminate\Validation\ValidationException;

final class UsernamePolicy
{
    /** @param list<string> $custom @return list<string> */
    public static function separators(string $preset, array $custom): array
    {
        return match ($preset) {
            'standard' => ['dot', 'underscore', 'hyphen'],
            'alphanumeric' => [],
            'underscore' => ['underscore'],
            'hyphen' => ['hyphen'],
            'custom' => array_values(array_intersect(['dot', 'underscore', 'hyphen'], $custom)),
            default => [],
        };
    }

    /** @return array{allow_username_edit:bool,username_pattern:string,username_min_length:int,username_max_length:int,username_allowed_separators:list<string>} */
    public function presentation(): array
    {
        $settings = app(RuntimeSettings::class)->read(AuthenticationSettings::class);

        return ['allow_username_edit' => $settings->allow_username_edit, 'username_pattern' => $settings->username_pattern, 'username_min_length' => $settings->username_min_length, 'username_max_length' => $settings->username_max_length, 'username_allowed_separators' => $settings->username_allowed_separators];
    }

    public function validate(string $username): void
    {
        $policy = $this->presentation();
        abort_unless($policy['allow_username_edit'], 403, 'Username editing is disabled.');
        // User chooses only bounded character names; regex syntax is never user-supplied.
        $characters = ['dot' => '\.', 'underscore' => '_', 'hyphen' => '\-'];
        $allowed = implode('', array_map(fn (string $key) => $characters[$key], $policy['username_allowed_separators']));
        $length = strlen($username);
        if ($length < $policy['username_min_length'] || $length > $policy['username_max_length'] || preg_match('/\A[a-z0-9][a-z0-9'.$allowed.']*\z/', $username) !== 1 || preg_match('/\Auser-[a-z0-9]{24}\z/', $username) === 1) {
            throw ValidationException::withMessages(['username' => ['Choose a username matching the configured pattern and length.']]);
        }
    }
}
