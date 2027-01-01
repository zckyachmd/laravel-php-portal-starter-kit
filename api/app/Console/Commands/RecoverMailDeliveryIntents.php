<?php

namespace App\Console\Commands;

use App\Services\Mail\MailDeliveryLedger;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Schema;

final class RecoverMailDeliveryIntents extends Command
{
    protected $signature = 'maintenance:recover-mail-delivery-intents';

    protected $description = 'Recover interrupted mail delivery intents without resending';

    public function handle(MailDeliveryLedger $service): int
    {
        if (Schema::hasTable('mail_deliveries')) {
            $service->recoverInterrupted();
        }

        return self::SUCCESS;
    }
}
