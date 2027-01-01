<?php

namespace App\Services\Auth;

use App\Services\Settings\RuntimeSettings;
use App\Settings\AuthenticationSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class LoginIdentifier
{
    public static function fromRequest(Request $request): ?string
    {
        $identifier = $request->input('identifier');

        if (! is_string($identifier) || strlen($identifier) > 255) {
            return null;
        }
        $normalized = Str::lower(trim($identifier));
        if (! str_contains($normalized, '@') && ! app(RuntimeSettings::class)->read(AuthenticationSettings::class)->allow_username_sign_in) {
            return null;
        }

        return $normalized;
    }

    public static function column(string $identifier): string
    {
        return str_contains($identifier, '@') ? 'email' : 'username';
    }
}
