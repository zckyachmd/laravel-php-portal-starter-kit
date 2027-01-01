<?php

namespace App\Jobs;

use App\Enums\Mail\MailDeliveryOutcome;
use App\Services\Access\TeamResetAssistance;
use App\Services\Mail\MailDeliveryTransport;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use RuntimeException;

final class SendTeamPasswordResetAssistance implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $backoff = 60;

    public function __construct(
        public readonly string $teamId,
        public readonly string $actorId,
        public readonly string $targetId,
        public readonly string $actorProof,
        public readonly string $targetProof,
        public readonly int $recoveryEpoch,
        public readonly int $actorRevision,
        public readonly int $targetRevision,
        private readonly ?string $deliveryId = null,
    ) {}

    public function handle(TeamResetAssistance $assistance): void
    {
        if (($this->deliveryId ?? null) === null) {
            throw new RuntimeException('A mail delivery intent is required.');
        }
        $outcome = app(MailDeliveryTransport::class)->run($this->deliveryId, fn () => $assistance->deliver($this->teamId, $this->actorId, $this->targetId, $this->actorProof, $this->targetProof, $this->recoveryEpoch, $this->actorRevision, $this->targetRevision));
        if ($outcome === MailDeliveryOutcome::Failed || $outcome === MailDeliveryOutcome::Uncertain) {
            throw new RuntimeException('Mail notification did not complete.');
        }
    }
}
