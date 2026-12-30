<?php

namespace App\News;

use App\Models\User;

/** Bind only after the real route, scope, invalidation, audit and inbox integrations are reviewed. */
interface NewsDeploymentReadiness
{
    public function available(): bool;

    public function activationChanged(User $actor, bool $enabled, int $version): void;
}
