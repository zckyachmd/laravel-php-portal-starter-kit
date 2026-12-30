<?php

namespace App\Chat\Admission;

use App\Chat\ChatParticipantWindow;

/** Admission metadata only, never a read grant or content projection. */
final readonly class ChatParticipantWindowRecord
{
    public function __construct(public string $participantId, public ChatParticipantWindow $window) {}
}
