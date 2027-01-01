<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementEvent;
use App\Models\User;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;

/** Real owned inbox adapter, operation audit and scoped invalidation must be integrated together. */
interface AnnouncementLifecycleIntegration
{
    public function available(): bool;

    public function activationChanged(User $actor, bool $enabled, int $version): void;

    public function mutationCommitted(AnnouncementWriteContext $context, AnnouncementDraft $draft, string $id, int $revision, AnnouncementEvent $event): void;
}
