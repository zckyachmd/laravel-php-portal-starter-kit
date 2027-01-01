<?php

namespace App\Providers;

use App\Services\Announcements\AnnouncementAddonAdapter;
use App\Services\Announcements\AnnouncementCurrentEligibility;
use App\Services\Announcements\AnnouncementDefaultLifecycleIntegration;
use App\Services\Announcements\AnnouncementDeploymentReadiness;
use App\Services\Announcements\AnnouncementFeatureEligibility;
use App\Services\Announcements\AnnouncementLifecycleIntegration;
use App\Services\Announcements\AnnouncementProductionReadiness;
use App\Services\Announcements\AnnouncementRuntimeWriteGate;
use App\Services\Announcements\AnnouncementWriteGate;
use App\Services\Announcements\AnnouncementWriter;
use Illuminate\Support\ServiceProvider;

final class AnnouncementRuntimeServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(AnnouncementDeploymentReadiness::class, AnnouncementProductionReadiness::class);
        $this->app->singleton(AnnouncementAddonAdapter::class);
        $this->app->tag([AnnouncementAddonAdapter::class], 'portal.optional-addons');
        $this->app->bind(AnnouncementFeatureEligibility::class, AnnouncementCurrentEligibility::class);
        $this->app->bind(AnnouncementWriteGate::class, AnnouncementRuntimeWriteGate::class);
        $this->app->bind(AnnouncementLifecycleIntegration::class, AnnouncementDefaultLifecycleIntegration::class);
        $this->app->bind(AnnouncementWriter::class, fn ($app) => new AnnouncementWriter($app->make(AnnouncementWriteGate::class), $app->make(AnnouncementLifecycleIntegration::class)));
    }
}
