<?php

namespace App\Console\Commands;

use App\Services\Operations\OperationsExports;
use Illuminate\Console\Command;

final class PruneOperationsExports extends Command
{
    protected $signature = 'maintenance:prune-operations-exports';

    protected $description = 'Prune expired operations export artifacts';

    public function handle(OperationsExports $service): int
    {
        $service->pruneExpired();

        return self::SUCCESS;
    }
}
