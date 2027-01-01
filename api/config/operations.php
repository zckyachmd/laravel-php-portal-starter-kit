<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Initial Operations Settings
    |--------------------------------------------------------------------------
    |
    | Fresh installation seeds Analytics (off by default) and Exports (on
    | by default). The persisted operations settings are authoritative after
    | installation; environment changes do not replace existing policy.
    | Analytics excludes raw URLs, request bodies, IPs and account/session IDs.
    |
    */

    'analytics_enabled' => env('PORTAL_ANALYTICS_ENABLED', false),
    'exports_enabled' => env('PORTAL_OPERATIONS_EXPORTS_ENABLED', true) === true,

];
