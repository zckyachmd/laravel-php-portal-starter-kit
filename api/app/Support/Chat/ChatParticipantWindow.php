<?php

namespace App\Support\Chat;

use InvalidArgumentException;

/** Pure admission-window arithmetic. Historical rows alone never grant read access. */
final readonly class ChatParticipantWindow
{
    public const MAX_SEQUENCE = 9007199254740990;

    public function __construct(
        public int $epoch,
        public int $joinedAfterSequence,
        public int $lastReadSequence,
    ) {
        if ($epoch < 1 || $epoch > self::MAX_SEQUENCE
            || $joinedAfterSequence < 0 || $joinedAfterSequence > self::MAX_SEQUENCE
            || $lastReadSequence < $joinedAfterSequence || $lastReadSequence > self::MAX_SEQUENCE) {
            throw new InvalidArgumentException('Invalid chat participant window.');
        }
    }

    public function contains(int $sequence): bool
    {
        return $sequence > $this->joinedAfterSequence && $sequence <= self::MAX_SEQUENCE;
    }

    public function advanceRead(int $sequence, int $currentHighWatermark): self
    {
        if ($currentHighWatermark < $this->lastReadSequence || $currentHighWatermark > self::MAX_SEQUENCE
            || $sequence < $this->lastReadSequence || $sequence > $currentHighWatermark) {
            throw new InvalidArgumentException('Invalid chat read cursor.');
        }

        return new self($this->epoch, $this->joinedAfterSequence, $sequence);
    }
}
