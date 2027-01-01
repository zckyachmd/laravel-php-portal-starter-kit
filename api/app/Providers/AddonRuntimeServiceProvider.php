<?php

namespace App\Providers;

use App\Services\Modules\Addons\AddonRuntimeRegistry;
use Illuminate\Support\ServiceProvider;

final class AddonRuntimeServiceProvider extends ServiceProvider
{
    public const ADAPTER_TAG = 'portal.optional-addons';

    public function register(): void
    {
        // Feature providers tag only their own concrete code-registered adapter.
        $this->app->singleton(AddonRuntimeRegistry::class, fn ($app) => new AddonRuntimeRegistry([...$app->tagged(self::ADAPTER_TAG)]));
    }
}
