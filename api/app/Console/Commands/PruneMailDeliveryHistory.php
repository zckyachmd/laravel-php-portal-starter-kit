<?php

namespace App\Console\Commands;

use App\Services\Mail\MailDeliveryLedger;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Schema;

final class PruneMailDeliveryHistory extends Command
{
    protected $signature = 'maintenance:prune-mail-delivery-history';

    protected $description = 'Purge expired mail delivery history';

    public function handle(MailDeliveryLedger $service): int
    {
        if (Schema::hasTable('mail_deliveries')) {
            $service->purgeExpired();
        }

        return self::SUCCESS;
    }
}
