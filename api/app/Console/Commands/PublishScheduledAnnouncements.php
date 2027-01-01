<?php

namespace App\Console\Commands;

use App\Services\Announcements\AnnouncementScheduling;
use Illuminate\Console\Command;

final class PublishScheduledAnnouncements extends Command
{
    protected $signature = 'maintenance:publish-scheduled-announcements';

    protected $description = 'Publish due scheduled announcements';

    public function handle(AnnouncementScheduling $service): int
    {
        $service->publishDue();

        return self::SUCCESS;
    }
}
