<?php

namespace App\Console\Commands;

use App\Services\Telemetry\OperationsTelemetry;
use Illuminate\Console\Command;

final class PruneOperationsAnalytics extends Command
{
    protected $signature = 'maintenance:prune-operations-analytics';

    protected $description = 'Prune expired operations analytics';

    public function handle(OperationsTelemetry $service): int
    {
        $service->pruneExpired();

        return self::SUCCESS;
    }
}
