<?php

namespace App\Support\Announcements;

use App\Enums\Installation\TeamsMode;
use App\Models\User;

/** Constructed only by the runtime authorization gate under the access mutation lock. */
final readonly class AnnouncementWriteContext
{
    public function __construct(
        public User $actor,
        public TeamsMode $mode,
        public ?string $ownTeamId,
    ) {}
}
