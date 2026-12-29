<?php

namespace App\Auth;

use Laravel\Passkeys\Passkeys;
use LogicException;

final class PasskeyAvailability
{
    public function __construct(private readonly VerificationLink $origin) {}

    public function enabled(): bool
    {
        return $this->trustedOrigin() !== null;
    }

    public function trustedOrigin(): ?string
    {
        if (config('portal.passkeys_enabled') !== true || ! class_exists(Passkeys::class)
            || config('passkeys.guard') !== 'web'
            || ! is_string(config('passkeys.user_handle_secret')) || blank(config('passkeys.user_handle_secret'))
            || ! is_string(config('app.key')) || blank(config('app.key'))
            || ! is_int(config('passkeys.timeout')) || config('passkeys.timeout') < 1) {
            return null;
        }

        try {
            $origin = $this->origin->publicOrigin();
        } catch (LogicException) {
            return null;
        }

        $host = parse_url($origin, PHP_URL_HOST);
        $allowed = config('passkeys.allowed_origins');
        // This Portal intentionally supports one canonical WebAuthn origin, not wildcards or cross-origin ceremonies.
        if (! is_string($host) || $host !== config('passkeys.relying_party_id')
            || ! ($host === 'localhost' || (str_contains($host, '.') && filter_var($host, FILTER_VALIDATE_IP) === false))
            || ! is_array($allowed) || array_values($allowed) !== [$origin]) {
            return null;
        }

        return $origin;
    }
}
