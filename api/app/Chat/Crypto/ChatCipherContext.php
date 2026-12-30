<?php

namespace App\Chat\Crypto;

use App\Installation\TeamsMode;
use Illuminate\Support\Str;
use InvalidArgumentException;

/** Record identity only; it does not establish participant or oversight authority. */
final readonly class ChatCipherContext
{
    private const MAX_COUNTER = 9007199254740990;

    /** @param array<string, int|string|null> $binding */
    private function __construct(private array $binding, public int $maxBytes) {}

    public static function message(
        TeamsMode $mode,
        ?string $teamId,
        string $conversationId,
        string $messageId,
        string $authorParticipantId,
        int $authorEpoch,
        int $sequence,
        int $version,
    ): self {
        foreach ([$authorEpoch, $sequence, $version] as $counter) {
            if ($counter < 1 || $counter > self::MAX_COUNTER) {
                throw new InvalidArgumentException('Invalid chat cipher context.');
            }
        }

        return new self([
            ...self::scope($mode, $teamId, $conversationId),
            'purpose' => 'message.body',
            'message' => self::uuid($messageId),
            'author_participant' => self::uuid($authorParticipantId),
            'author_epoch' => $authorEpoch,
            'sequence' => $sequence,
            'version' => $version,
        ], 32000);
    }

    public static function channelName(string $teamId, string $conversationId): self
    {
        return new self([
            ...self::scope(TeamsMode::TeamWorkspace, $teamId, $conversationId),
            'purpose' => 'channel.name',
        ], 512);
    }

    /** @return array<string, int|string|null> */
    public function binding(): array
    {
        return $this->binding;
    }

    /** @return array<string, string|null> */
    private static function scope(TeamsMode $mode, ?string $teamId, string $conversationId): array
    {
        if (($mode === TeamsMode::TeamWorkspace) !== ($teamId !== null)) {
            throw new InvalidArgumentException('Invalid chat cipher context.');
        }

        return [
            'mode' => $mode->value,
            'team' => $teamId === null ? null : self::uuid($teamId),
            'conversation' => self::uuid($conversationId),
        ];
    }

    private static function uuid(string $value): string
    {
        if (! Str::isUuid($value)) {
            throw new InvalidArgumentException('Invalid chat cipher context.');
        }

        return strtolower($value);
    }
}
