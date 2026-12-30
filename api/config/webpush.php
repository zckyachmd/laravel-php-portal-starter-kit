<?php

return [
    // Deployment-only capability. Never expose the private key or store it in Settings.
    'enabled' => env('PORTAL_WEB_PUSH_ENABLED', false) === true,
    'subject' => env('PORTAL_WEB_PUSH_SUBJECT'),
    'public_key' => env('PORTAL_WEB_PUSH_PUBLIC_KEY'),
    'private_key' => env('PORTAL_WEB_PUSH_PRIVATE_KEY'),
];
