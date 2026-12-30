<?php

namespace App\Chat;

use App\Chat\Admission\ChatParticipantIdentity;

final readonly class ChatDirectConversationRow
{
    public function __construct(public string $id, public ChatParticipantIdentity $peer, public int $lastSequence) {}
}
