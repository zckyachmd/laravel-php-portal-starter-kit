<?php

namespace App\Services\Announcements;

use App\Models\User;

final class AnnouncementProductionReadiness implements AnnouncementDeploymentReadiness
{
    public function available(): bool
    {
        return app()->bound(AnnouncementLifecycleIntegration::class)
            && app(AnnouncementLifecycleIntegration::class)->available();
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void
    {
        if (app()->bound(AnnouncementLifecycleIntegration::class)) {
            app(AnnouncementLifecycleIntegration::class)->activationChanged($actor, $enabled, $version);
        }
    }
}
