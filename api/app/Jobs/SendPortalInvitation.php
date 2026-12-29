<?php

namespace App\Jobs;

use App\Access\InvitationService;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class SendPortalInvitation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const TIMEOUT = 30;

    public int $tries = 1;

    public int $timeout = self::TIMEOUT;

    public bool $failOnTimeout = true;

    public function __construct(public readonly string $id, public readonly int $generation, private readonly string $code) {}

    public function handle(InvitationService $invitations): void
    {
        $invitations->deliver($this->id, $this->generation, $this->code);
    }

    public function failed(): void
    {
        app(InvitationService::class)->failDelivery($this->id, $this->generation);
    }
}
