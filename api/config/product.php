<?php

use App\Support\Installation\ProductProfile;

/*
|--------------------------------------------------------------------------
| Product Identity
|--------------------------------------------------------------------------
|
| The committed manifest selects the immutable product before installation.
| Runtime configuration and environment variables cannot override it.
|
*/
// Missing is an explicit unconfigured state, never the template's mode.
// Artisan package discovery and product:configure can boot before configuration.
$path = base_path('product.json');

return file_exists($path) || is_link($path) ? ProductProfile::read($path) : null;
