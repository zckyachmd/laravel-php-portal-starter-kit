<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Realtime Invalidation
    |--------------------------------------------------------------------------
    |
    | Off by default. Requires database sessions, the Reverb broadcaster and
    | configured app ID/key/secret. Presence and invalidations must not be
    | treated as authorization or durable data; unavailable transport falls
    | back to the application reconciliation path.
    |
    */

    'enabled' => env('PORTAL_REALTIME_ENABLED', false),

    /*
    |--------------------------------------------------------------------------
    | Presence Storage
    |--------------------------------------------------------------------------
    |
    | Presence is requested by default but requires a valid public realtime
    | endpoint. Use file on one node, redis for a shared ephemeral cache;
    | array is reserved for tests. Redis is not required for durable database
    | sessions, queue or business records.
    |
    */

    'presence_enabled' => env('PORTAL_PRESENCE_ENABLED', true),
    'presence_store' => env('PORTAL_PRESENCE_STORE', 'file'),

    /*
    |--------------------------------------------------------------------------
    | Browser-Facing Reverb Endpoint
    |--------------------------------------------------------------------------
    |
    | Optional public host, port, scheme and path overrides. Null host/port/
    | scheme use the broadcaster options; empty path means the origin root.
    | Production requires the application HTTPS origin (same host and port).
    | Only localhost / 127.0.0.1 may use local development exceptions.
    |
    */

    'public_host' => env('REVERB_PUBLIC_HOST'),
    'public_port' => env('REVERB_PUBLIC_PORT'),
    'public_scheme' => env('REVERB_PUBLIC_SCHEME'),
    'public_path' => env('REVERB_PUBLIC_PATH', ''),

];
