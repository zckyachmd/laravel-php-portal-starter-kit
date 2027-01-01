<?php

namespace App\Support\Chat;

use App\Support\Chat\Admission\ChatParticipantIdentity;

final readonly class ChatDirectConversationRow
{
    public function __construct(public string $id, public ChatParticipantIdentity $peer, public int $lastSequence) {}
}
