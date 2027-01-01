<?php

namespace App\Jobs;

use App\Services\Access\InvitationService;
use App\Services\Mail\MailDeliveryTransport;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use RuntimeException;

final class SendPortalInvitation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const TIMEOUT = 30;

    public int $tries = 1;

    public int $timeout = self::TIMEOUT;

    public bool $failOnTimeout = true;

    public function __construct(public readonly string $id, public readonly int $generation, private readonly string $code, private readonly ?string $deliveryId = null) {}

    public function handle(InvitationService $invitations): void
    {
        if (($this->deliveryId ?? null) === null) {
            $invitations->failDelivery($this->id, $this->generation);
            throw new RuntimeException('A mail delivery intent is required.');
        }
        app(MailDeliveryTransport::class)->run($this->deliveryId, fn () => $invitations->deliver($this->id, $this->generation, $this->code));
    }

    public function failed(): void
    {
        app(InvitationService::class)->failDelivery($this->id, $this->generation);
    }
}
