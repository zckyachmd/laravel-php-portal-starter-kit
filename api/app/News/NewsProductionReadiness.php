<?php

namespace App\News;

use App\Models\User;

final class NewsProductionReadiness implements NewsDeploymentReadiness
{
    public function available(): bool
    {
        return app()->bound(NewsLifecycleIntegration::class)
            && app(NewsLifecycleIntegration::class)->available();
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void
    {
        if (app()->bound(NewsLifecycleIntegration::class)) {
            app(NewsLifecycleIntegration::class)->activationChanged($actor, $enabled, $version);
        }
    }
}
