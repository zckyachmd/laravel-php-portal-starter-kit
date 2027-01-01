<?php

namespace App\Support\Chat\Messaging;

use App\Enums\Chat\ChatMessageOperationAction;

/** Prior committed operation metadata, never the current body or latest version. */
final readonly class ChatCommittedOperation
{
    public function __construct(public string $messageId, public int $sequence, public int $resultVersion, public ChatMessageOperationAction $action) {}
}
