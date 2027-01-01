<?php

namespace App\Support\Chat\Messaging;

/** Metadata of the committed operation, not a claim about a newer message version. */
final readonly class ChatMessageMutationReceipt
{
    public function __construct(public string $messageId, public int $resultVersion, public string $resultState, public bool $replayed) {}
}
