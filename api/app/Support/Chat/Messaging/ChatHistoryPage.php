<?php

namespace App\Support\Chat\Messaging;

use App\Enums\Chat\ChatHistoryDenial;
use App\Exceptions\Chat\ChatHistoryDenied;
use SensitiveParameter;

/** Authorized, request-lifetime content projection, never queue/cache/serialized state. */
final readonly class ChatHistoryPage
{
    /** @param list<array<string, int|string|bool|null>> $messages */
    public function __construct(#[SensitiveParameter] private array $messages, public ?ChatHistoryCursor $nextCursor) {}

    /** @return list<array<string, int|string|bool|null>> */
    public function messages(): array
    {
        return $this->messages;
    }

    /** @return array{count:int,has_older:bool} */
    public function __debugInfo(): array
    {
        return ['count' => count($this->messages), 'has_older' => $this->nextCursor !== null];
    }

    /** @return never */
    public function __serialize(): array
    {
        throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
    }

    /** @param array<mixed> $data */
    public function __unserialize(#[SensitiveParameter] array $data): void
    {
        throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
    }
}
