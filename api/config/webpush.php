<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Web Push Deployment Capability
    |--------------------------------------------------------------------------
    |
    | Off by default at runtime; requires database sessions and valid VAPID
    | credentials. The subject is a mailto contact, and the public/private
    | keys are URL-safe encoded P-256 key material. Store the private key
    | only in protected server configuration, never the client, logs or
    | Settings. Per-user/device consent and module policy still apply.
    |
    */

    'enabled' => env('PORTAL_WEB_PUSH_ENABLED', false) === true,
    'subject' => env('PORTAL_WEB_PUSH_SUBJECT'),
    'public_key' => env('PORTAL_WEB_PUSH_PUBLIC_KEY'),
    'private_key' => env('PORTAL_WEB_PUSH_PRIVATE_KEY'),

];
