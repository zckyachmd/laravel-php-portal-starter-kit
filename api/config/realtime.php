<?php

return [
    'enabled' => env('PORTAL_REALTIME_ENABLED', false),
    'presence_enabled' => env('PORTAL_PRESENCE_ENABLED', true),
    'presence_store' => env('PORTAL_PRESENCE_STORE', 'file'),
    'public_host' => env('REVERB_PUBLIC_HOST'),
    'public_port' => env('REVERB_PUBLIC_PORT'),
    'public_scheme' => env('REVERB_PUBLIC_SCHEME'),
    'public_path' => env('REVERB_PUBLIC_PATH', ''),
];
