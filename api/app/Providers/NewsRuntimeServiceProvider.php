<?php

namespace App\Providers;

use App\News\NewsAddonAdapter;
use App\News\NewsCurrentEligibility;
use App\News\NewsDeploymentReadiness;
use App\News\NewsFeatureEligibility;
use App\News\NewsProductionReadiness;
use App\News\NewsRuntimeWriteGate;
use App\News\NewsWriteGate;
use Illuminate\Support\ServiceProvider;

final class NewsRuntimeServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(NewsDeploymentReadiness::class, NewsProductionReadiness::class);
        $this->app->singleton(NewsAddonAdapter::class);
        $this->app->tag([NewsAddonAdapter::class], 'portal.optional-addons');
        $this->app->bind(NewsFeatureEligibility::class, NewsCurrentEligibility::class);
        $this->app->bind(NewsWriteGate::class, NewsRuntimeWriteGate::class);
    }
}
