<?php

namespace App\Jobs;

use App\Services\Operations\OperationsExports;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;

final class BuildOperationsExport implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public function __construct(public readonly string $id) {}

    public function handle(OperationsExports $exports): void
    {
        $exports->generate($this->id);
    }

    public function failed(?\Throwable $error): void
    {
        app(OperationsExports::class)->fail($this->id);
    }
}
