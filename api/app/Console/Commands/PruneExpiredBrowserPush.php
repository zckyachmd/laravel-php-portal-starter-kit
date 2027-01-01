<?php

namespace App\Console\Commands;

use App\Services\Notifications\PushSubscriptions;
use Illuminate\Console\Command;

final class PruneExpiredBrowserPush extends Command
{
    protected $signature = 'maintenance:prune-expired-browser-push';

    protected $description = 'Prune expired browser push subscriptions';

    public function handle(PushSubscriptions $service): int
    {
        $service->pruneExpired();

        return self::SUCCESS;
    }
}
