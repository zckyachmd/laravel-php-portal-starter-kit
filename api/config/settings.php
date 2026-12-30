<?php

use App\Services\Settings\PrimarySettingsRepository;
use App\Settings\AdmissionSettings;
use App\Settings\ApplicationSettings;
use App\Settings\AuthenticationSettings;
use App\Settings\BrandingSettings;
use App\Settings\ChatSettings;
use App\Settings\NewsSettings;
use App\Settings\OperationsSettings;
use App\Settings\ProfileSettings;

return [
    'settings' => [ApplicationSettings::class, BrandingSettings::class, ProfileSettings::class, AuthenticationSettings::class, AdmissionSettings::class, OperationsSettings::class, NewsSettings::class, ChatSettings::class],
    'setting_class_path' => app_path('Settings'),
    'migrations_paths' => [],
    'default_repository' => 'database',
    'repositories' => [
        'database' => ['type' => PrimarySettingsRepository::class, 'model' => null, 'table' => 'settings', 'connection' => null],
    ],
    'encoder' => null,
    'decoder' => null,
    // Security policies must never resolve from a stale shared settings cache.
    'cache' => ['enabled' => false, 'store' => null, 'prefix' => null, 'ttl' => null, 'memo' => false],
    'global_casts' => [],
    'auto_discover_settings' => [],
    'discovered_settings_cache_path' => base_path('bootstrap/cache'),
];
