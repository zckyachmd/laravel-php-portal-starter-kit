<?php

namespace App\Jobs;

use App\Access\TeamResetAssistance;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class SendTeamPasswordResetAssistance implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 3;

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
    ) {}

    public function handle(TeamResetAssistance $assistance): void
    {
        $assistance->deliver($this->teamId, $this->actorId, $this->targetId, $this->actorProof, $this->targetProof, $this->recoveryEpoch, $this->actorRevision, $this->targetRevision);
    }
}
