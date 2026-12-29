<?php

namespace App\Auth;

use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class LoginIdentifier
{
    public static function fromRequest(Request $request): ?string
    {
        $identifier = $request->input('identifier');

        return is_string($identifier) && strlen($identifier) <= 255 ? Str::lower(trim($identifier)) : null;
    }

    public static function column(string $identifier): string
    {
        return str_contains($identifier, '@') ? 'email' : 'username';
    }
}
