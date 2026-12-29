<?php

return [
    // Explicit deployment opt-in; request bodies, full URLs, IPs, sessions,
    // account IDs and raw diagnostics never enter the metrics store.
    'analytics_enabled' => env('PORTAL_ANALYTICS_ENABLED', false) === true,
    'exports_enabled' => env('PORTAL_OPERATIONS_EXPORTS_ENABLED', true) === true,
];
