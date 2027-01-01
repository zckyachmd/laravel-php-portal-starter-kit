<?php

namespace App\Support\Chat\Messaging;

/** Current viewer-level action capability, still intersected with each own message/window. */
final readonly class ChatHistoryAuthorActions
{
    public function __construct(public bool $edit, public bool $delete, public int $editMinutes, public int $asOf) {}

    public static function none(): self
    {
        return new self(false, false, 0, now()->timestamp);
    }
}
