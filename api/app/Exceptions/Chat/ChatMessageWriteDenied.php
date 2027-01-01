<?php

namespace App\Exceptions\Chat;

use App\Enums\Chat\ChatMessageWriteDenial;
use RuntimeException;

final class ChatMessageWriteDenied extends RuntimeException
{
    public function __construct(public readonly ChatMessageWriteDenial $reason)
    {
        parent::__construct('Chat message unavailable.');
    }
}
