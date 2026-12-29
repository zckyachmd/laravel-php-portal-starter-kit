<?php

namespace App\Jobs;

use App\Services\Telemetry\OperationsHealth;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;

final class OperationsQueueHeartbeat implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 5;

    public function __construct(public readonly string $id) {}

    public function handle(OperationsHealth $health): void
    {
        $health->completeHeartbeat($this->id);
    }
}
