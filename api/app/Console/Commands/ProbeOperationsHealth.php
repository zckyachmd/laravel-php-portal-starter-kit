<?php

namespace App\Console\Commands;

use App\Services\Telemetry\OperationsHealth;
use Illuminate\Console\Command;

final class ProbeOperationsHealth extends Command
{
    protected $signature = 'maintenance:probe-operations-health';

    protected $description = 'Probe configured operations health signals';

    public function handle(OperationsHealth $service): int
    {
        $service->probe();

        return self::SUCCESS;
    }
}
