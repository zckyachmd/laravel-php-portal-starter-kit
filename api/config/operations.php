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

    /*
    |----------------------------------------------------------------------
    | Deployment-owned Health Probes
    |----------------------------------------------------------------------
    |
    | Compose sets a fixed topology marker. Only the matching internal
    | service aliases and standard ports are eligible in addition to
    | loopback. A standalone deployment never probes remote destinations.
    |
    */
    'health_compose_topology' => env('PORTAL_HEALTH_COMPOSE_TOPOLOGY'),
    'health_scheduler_expected' => env('PORTAL_HEALTH_SCHEDULER_EXPECTED', true) === true,

];
