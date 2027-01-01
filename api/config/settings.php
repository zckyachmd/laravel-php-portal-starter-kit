<?php

use App\Services\Settings\PrimarySettingsRepository;
use App\Settings\AdmissionSettings;
use App\Settings\AnnouncementSettings;
use App\Settings\ApplicationAppearanceSettings;
use App\Settings\ApplicationSettings;
use App\Settings\AuthenticationSettings;
use App\Settings\BrandingSettings;
use App\Settings\ChatSettings;
use App\Settings\NavigationSettings;
use App\Settings\OperationsSettings;
use App\Settings\ProfileSettings;

return [

    /*
    |--------------------------------------------------------------------------
    | Typed Settings Classes
    |--------------------------------------------------------------------------
    |
    | Register application-owned settings explicitly. Persisted settings are
    | the source of truth; installation seeds defaults only for absent data.
    |
    */

    'settings' => [ApplicationSettings::class, ApplicationAppearanceSettings::class, BrandingSettings::class, ProfileSettings::class, AuthenticationSettings::class, AdmissionSettings::class, OperationsSettings::class, NavigationSettings::class, AnnouncementSettings::class, ChatSettings::class],
    'setting_class_path' => app_path('Settings'),
    'migrations_paths' => [],

    /*
    |--------------------------------------------------------------------------
    | Settings Repository
    |--------------------------------------------------------------------------
    |
    | Use the primary database repository and canonical settings table. Do
    | not point security policy reads to a separate or lagging replica.
    |
    */

    'default_repository' => 'database',
    'repositories' => [
        'database' => ['type' => PrimarySettingsRepository::class, 'model' => null, 'table' => 'settings', 'connection' => null],
    ],
    'encoder' => null,
    'decoder' => null,

    /*
    |--------------------------------------------------------------------------
    | Settings Cache
    |--------------------------------------------------------------------------
    |
    | Disabled intentionally: authorization, admission and other sensitive
    | policy must not resolve from stale shared settings cache.
    |
    */

    'cache' => ['enabled' => false, 'store' => null, 'prefix' => null, 'ttl' => null, 'memo' => false],

    /*
    |--------------------------------------------------------------------------
    | Settings Discovery and Casts
    |--------------------------------------------------------------------------
    |
    | Settings are registered explicitly above, with no automatic discovery
    | or global casts. The cache path follows Laravel bootstrap conventions.
    |
    */

    'global_casts' => [],
    'auto_discover_settings' => [],
    'discovered_settings_cache_path' => base_path('bootstrap/cache'),

];
