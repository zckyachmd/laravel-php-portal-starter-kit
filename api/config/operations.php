<?php

return [
    // Legacy cutover inputs only. Runtime policy lives in the settings repository.
    // No raw URLs, request bodies, IPs, session or account IDs enter metrics.
    'analytics_enabled' => env('PORTAL_ANALYTICS_ENABLED', false),
    'exports_enabled' => env('PORTAL_OPERATIONS_EXPORTS_ENABLED', true) === true,
];
