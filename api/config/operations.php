<?php

return [
    // A null bootstrap value allows the reviewed fresh-install marker to choose
    // the default. Upgrades retain the old effective policy; runtime is DB only.
    // No raw URLs, request bodies, IPs, session or account IDs enter metrics.
    'analytics_enabled' => env('PORTAL_ANALYTICS_ENABLED'),
    'exports_enabled' => env('PORTAL_OPERATIONS_EXPORTS_ENABLED', true) === true,
];
