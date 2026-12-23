<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Portal URL Prefix
    |--------------------------------------------------------------------------
    |
    | Empty by default, serving the public SPA at the origin root. To mount it
    | at a subpath (for example, /portal), set PORTAL_URL_PREFIX to the same
    | canonical path in the API runtime and Vite build environments. Use a
    | lowercase path without a trailing slash, query, fragment or reserved
    | /api, /sanctum or /up root. Invalid prefixes fail application startup.
    | APP_URL remains origin-only and API, CSRF and liveness routes stay at
    | the origin root. Never scope the session cookie to the SPA prefix.
    |
    */

    'url_prefix' => env('PORTAL_URL_PREFIX', ''),

    /*
    |--------------------------------------------------------------------------
    | Required Multi-Factor Authentication
    |--------------------------------------------------------------------------
    |
    | Portal access requires an eligible enrolled factor by default. Only an
    | explicit boolean false disables this enrollment requirement; malformed
    | values retain the secure default. Fortify configures the underlying MFA
    | feature and methods, whereas this setting governs portal access.
    |
    */

    'mfa_required' => env('PORTAL_MFA_REQUIRED', true) !== false,

    /*
    |--------------------------------------------------------------------------
    | Public Registration
    |--------------------------------------------------------------------------
    |
    | Account registration is opt-in. Only an explicit boolean true permits
    | the versioned registration endpoint; missing or malformed values deny
    | it. Registration never automatically assigns a team, role or capability.
    | Fortify handles registration mechanics; the portal owns admission policy.
    |
    */

    'registration_enabled' => env('PORTAL_REGISTRATION_ENABLED', false) === true,

    /*
    |--------------------------------------------------------------------------
    | Passkey Availability
    |--------------------------------------------------------------------------
    |
    | Passkeys are opt-in. Enable only after validating the deployment origin
    | and supported authenticators. Missing or malformed values leave passkeys
    | disabled. WebAuthn origin, relying party ID, secret and timeout are
    | configured by the native passkeys and Fortify configuration, not here.
    |
    */

    'passkeys_enabled' => env('PORTAL_PASSKEYS_ENABLED', false) === true,

    /*
    |--------------------------------------------------------------------------
    | Pending Sign-In Challenge Lifetime
    |--------------------------------------------------------------------------
    |
    | Maximum lifetime, in seconds, of an unfinished sign-in challenge. This
    | applies to the portal's restricted session, independently of Fortify's
    | authenticator time window and the passkey ceremony timeout. Expiry
    | requires a fresh sign-in attempt.
    |
    */

    'challenge_timeout' => 300,

    /*
    |--------------------------------------------------------------------------
    | Pending Account Email Change Lifetime
    |--------------------------------------------------------------------------
    |
    | Lifetime, in minutes, of the signed one-use confirmation for a pending
    | account email change. The existing verified address remains authoritative
    | until confirmation succeeds. Initial account verification and password
    | reset use Laravel's native auth configuration, not this setting.
    |
    */

    'pending_email_timeout_minutes' => 60,

];
