<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatHistoryDenial;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Support\Chat\Messaging\ChatHistoryCursor;
use Illuminate\Support\Facades\Crypt;
use SensitiveParameter;
use Throwable;

/** Space-only cursor format prevents interchange with direct history tokens. */
final class ChatSpaceHistoryCursorCodec
{
    public function encode(ChatHistoryCursor $cursor): string
    {
        try {
            return Crypt::encryptString(json_encode(['format' => 'chat-space-cursor-v1', 'space_id' => $cursor->conversationId, 'participant_id' => $cursor->participantId, 'epoch' => $cursor->epoch, 'before_sequence' => $cursor->beforeSequence], JSON_THROW_ON_ERROR));
        } catch (Throwable) {
            throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
        }
    }

    public function decode(#[SensitiveParameter] string $token): ChatHistoryCursor
    {
        if ($token === '' || strlen($token) > 2048) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
        }
        try {
            $data = json_decode(Crypt::decryptString($token), true, 8, JSON_THROW_ON_ERROR);
            if (! is_array($data) || count($data) !== 5 || ($data['format'] ?? null) !== 'chat-space-cursor-v1' || ! is_string($data['space_id'] ?? null) || ! is_string($data['participant_id'] ?? null) || ! is_int($data['epoch'] ?? null) || ! is_int($data['before_sequence'] ?? null)) {
                throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
            }

            return new ChatHistoryCursor($data['space_id'], $data['participant_id'], $data['epoch'], $data['before_sequence']);
        } catch (Throwable) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
        }
    }
}
