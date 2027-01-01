<?php

namespace App\Support\Chat\Messaging;

use App\Enums\Chat\ChatHistoryDenial;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Support\Chat\ChatParticipantWindow;
use Illuminate\Support\Str;

/** Internal bounded viewer cursor. Future wire codec must enforce this same binding. */
final readonly class ChatHistoryCursor
{
    public string $conversationId;

    public string $participantId;

    public function __construct(string $conversationId, string $participantId, public int $epoch, public int $beforeSequence)
    {
        if (! Str::isUuid($conversationId) || ! Str::isUuid($participantId)
            || $epoch < 1 || $epoch > ChatParticipantWindow::MAX_SEQUENCE
            || $beforeSequence < 1 || $beforeSequence > ChatParticipantWindow::MAX_SEQUENCE) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
        }
        $this->conversationId = strtolower($conversationId);
        $this->participantId = strtolower($participantId);
    }
}
