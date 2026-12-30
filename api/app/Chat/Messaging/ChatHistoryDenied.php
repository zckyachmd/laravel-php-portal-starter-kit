<?php

namespace App\Chat\Messaging;

use RuntimeException;

final class ChatHistoryDenied extends RuntimeException
{
    public function __construct(public readonly ChatHistoryDenial $reason)
    {
        parent::__construct('Chat history unavailable.');
    }
}
