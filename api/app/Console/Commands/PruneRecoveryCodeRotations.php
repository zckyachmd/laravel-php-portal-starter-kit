<?php

namespace App\Console\Commands;

use App\Services\Auth\RecoveryCodeRotation;
use Illuminate\Console\Command;

final class PruneRecoveryCodeRotations extends Command
{
    protected $signature = 'maintenance:prune-recovery-code-rotations';

    protected $description = 'Prune expired recovery-code rotation drafts';

    public function handle(RecoveryCodeRotation $service): int
    {
        $service->pruneExpired();

        return self::SUCCESS;
    }
}
