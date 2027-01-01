<?php

namespace App\Console\Commands;

use App\Services\Chat\ChatRetentionPruner;
use Illuminate\Console\Command;

final class PruneChatExpiredContent extends Command
{
    protected $signature = 'maintenance:prune-chat-expired-content';

    protected $description = 'Prune expired Chat content and operation receipts';

    public function handle(ChatRetentionPruner $service): int
    {
        $service->pruneExpired();

        return self::SUCCESS;
    }
}
