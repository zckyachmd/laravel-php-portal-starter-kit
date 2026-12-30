<?php

namespace App\News;

use App\Models\User;

/** Real owned inbox adapter, operation audit and scoped invalidation must be integrated together. */
interface NewsLifecycleIntegration
{
    public function available(): bool;

    public function activationChanged(User $actor, bool $enabled, int $version): void;

    public function mutationCommitted(NewsWriteContext $context, NewsDraft $draft, string $id, int $revision, NewsEvent $event): void;
}
