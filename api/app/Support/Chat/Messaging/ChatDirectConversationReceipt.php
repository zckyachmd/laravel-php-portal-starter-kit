<?php

namespace App\Support\Chat\Messaging;

/** Own admission metadata only; never a peer identity or historical message projection. */
final readonly class ChatDirectConversationReceipt
{
    public function __construct(public string $conversationId, public string $participantId, public int $epoch, public bool $created) {}
}
