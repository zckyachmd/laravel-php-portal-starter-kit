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
    'installation_bootstrap_version' => env('PORTAL_INSTALLATION_BOOTSTRAP_VERSION'),

    /*
    |--------------------------------------------------------------------------
    | Required Multi-Factor Authentication
    |--------------------------------------------------------------------------
    |
    | Seeds the typed authentication policy once during initial migration.
    | A clean installation does not force enrollment unless explicitly enabled.
    | Malformed values fail closed; enrolled factors still require proof on
    | sign-in. After migration, the persisted policy is authoritative.
    |
    */

    'mfa_required' => env('PORTAL_MFA_REQUIRED', false) !== false,

    /*
    |--------------------------------------------------------------------------
    | Public Registration
    |--------------------------------------------------------------------------
    |
    | Bootstrap defaults are enabled for registration and password recovery.
    | Explicit false or malformed values deny admission. The typed persisted
    | policy takes precedence after migration. No automatic role or team grant.
    | Invitation is reserved until the access lifecycle is implemented.
    |
    */

    'registration_enabled' => env('PORTAL_REGISTRATION_ENABLED', true) === true,
    'forgot_password_enabled' => env('PORTAL_FORGOT_PASSWORD_ENABLED', true) === true,
    'reset_email_enabled' => env('PORTAL_RESET_EMAIL_ENABLED', true) === true,
    'invitation_enabled' => env('PORTAL_INVITATION_ENABLED', true) === true,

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

    'passkeys_enabled' => env('PORTAL_PASSKEYS_ENABLED', false) === true, // Legacy cutover input only.
    'passkeys_capable' => env('PORTAL_PASSKEYS_CAPABLE', false) === true,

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
