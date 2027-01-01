<?php

namespace App\Support\Chat\Crypto;

use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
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

    public static function messageOperation(
        TeamsMode $mode,
        ?string $teamId,
        string $conversationId,
        string $messageId,
        string $authorParticipantId,
        int $authorEpoch,
        string $operationId,
        string $action,
        int $expectedVersion,
        int $resultVersion,
    ): self {
        $validAction = match ($action) {
            'create' => $expectedVersion === 0 && $resultVersion === 1,
            'edit', 'delete' => $expectedVersion >= 1 && $expectedVersion < self::MAX_COUNTER && $resultVersion === $expectedVersion + 1,
            default => false,
        };
        if (! $validAction || $authorEpoch < 1 || $authorEpoch > self::MAX_COUNTER || $resultVersion > self::MAX_COUNTER || ! Str::isUuid($operationId, 7)) {
            throw new InvalidArgumentException('Invalid chat cipher context.');
        }

        return new self([
            ...self::scope($mode, $teamId, $conversationId),
            'purpose' => 'message.operation',
            'message' => self::uuid($messageId),
            'author_participant' => self::uuid($authorParticipantId),
            'author_epoch' => $authorEpoch,
            'operation' => self::uuid($operationId),
            'action' => $action,
            'expected_version' => $expectedVersion,
            'result_version' => $resultVersion,
        ], 64);
    }

    public static function channelName(string $teamId, string $conversationId): self
    {
        return new self([
            ...self::scope(TeamsMode::TeamWorkspace, $teamId, $conversationId),
            'purpose' => 'channel.name',
        ], 512);
    }

    /** Dedicated space context; direct ciphertext is never interchangeable with space ciphertext. */
    public static function spaceMessage(TeamsMode $mode, ?string $teamId, ChatSpaceKind $kind, string $spaceId, string $messageId, string $authorParticipantId, int $authorEpoch, int $sequence, int $version): self
    {
        foreach ([$authorEpoch, $sequence, $version] as $counter) {
            if ($counter < 1 || $counter > self::MAX_COUNTER) {
                throw new InvalidArgumentException('Invalid chat cipher context.');
            }
        }

        return new self([
            ...self::scope($mode, $teamId, $spaceId),
            'kind' => $kind->value,
            'purpose' => 'space.message.body',
            'message' => self::uuid($messageId),
            'author_participant' => self::uuid($authorParticipantId),
            'author_epoch' => $authorEpoch,
            'sequence' => $sequence,
            'version' => $version,
        ], 32000);
    }

    public static function spaceMessageOperation(TeamsMode $mode, ?string $teamId, ChatSpaceKind $kind, string $spaceId, string $messageId, string $authorParticipantId, int $authorEpoch, string $operationId, string $action, int $expectedVersion, int $resultVersion): self
    {
        $validAction = match ($action) {
            'create' => $expectedVersion === 0 && $resultVersion === 1,
            'edit', 'delete' => $expectedVersion >= 1 && $expectedVersion < self::MAX_COUNTER && $resultVersion === $expectedVersion + 1,
            default => false,
        };
        if (! $validAction || $authorEpoch < 1 || $authorEpoch > self::MAX_COUNTER || $resultVersion > self::MAX_COUNTER || ! Str::isUuid($operationId, 7)) {
            throw new InvalidArgumentException('Invalid chat cipher context.');
        }

        return new self([
            ...self::scope($mode, $teamId, $spaceId),
            'kind' => $kind->value,
            'purpose' => 'space.message.operation',
            'message' => self::uuid($messageId),
            'author_participant' => self::uuid($authorParticipantId),
            'author_epoch' => $authorEpoch,
            'operation' => self::uuid($operationId),
            'action' => $action,
            'expected_version' => $expectedVersion,
            'result_version' => $resultVersion,
        ], 64);
    }

    /** Separate space metadata context; does not authorize access or expose the title. */
    public static function spaceName(TeamsMode $mode, ?string $teamId, string $spaceId, ChatSpaceKind $kind): self
    {
        return new self([
            ...self::scope($mode, $teamId, $spaceId),
            'purpose' => 'space.name',
            'kind' => $kind->value,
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
