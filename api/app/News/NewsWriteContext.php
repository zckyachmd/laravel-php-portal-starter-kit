<?php

namespace App\News;

use App\Installation\TeamsMode;
use App\Models\User;

/** Constructed only by the runtime authorization gate under the access mutation lock. */
final readonly class NewsWriteContext
{
    public function __construct(
        public User $actor,
        public TeamsMode $mode,
        public ?string $ownTeamId,
    ) {}
}
