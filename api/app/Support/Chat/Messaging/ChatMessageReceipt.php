<?php

namespace App\Support\Chat\Messaging;

/** Metadata-only committed receipt. No plaintext, ciphertext, key version or recipient data. */
final readonly class ChatMessageReceipt
{
    public function __construct(public string $messageId, public int $sequence, public bool $replayed) {}
}
