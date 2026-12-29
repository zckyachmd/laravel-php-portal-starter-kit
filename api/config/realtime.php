<?php

return [
    'enabled' => env('PORTAL_REALTIME_ENABLED', false),
    'public_host' => env('REVERB_PUBLIC_HOST'),
    'public_port' => env('REVERB_PUBLIC_PORT'),
    'public_scheme' => env('REVERB_PUBLIC_SCHEME'),
    'public_path' => env('REVERB_PUBLIC_PATH', ''),
];
