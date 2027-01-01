<?php

namespace App\Support\Chat;

use App\Enums\Chat\ChatConversationKind;
use App\Enums\Installation\TeamsMode;
use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * Pure scope identity, not authorization. Callers must obtain the mode from
 * InstallationProfile and the team ID from a current admitted workspace.
 */
final readonly class ChatScope
{
    private function __construct(
        public TeamsMode $mode,
        public ?string $teamId,
    ) {}

    public static function forMode(TeamsMode $mode, ?string $teamId): self
    {
        if ($mode === TeamsMode::SingleWorkspace) {
            if ($teamId !== null) {
                throw new InvalidArgumentException('Invalid chat scope.');
            }

            return new self($mode, null);
        }

        if ($teamId === null || ! Str::isUuid($teamId)) {
            throw new InvalidArgumentException('Invalid chat scope.');
        }

        return new self($mode, strtolower($teamId));
    }

    public function permitsKind(ChatConversationKind $kind): bool
    {
        return $kind === ChatConversationKind::Direct || $this->mode === TeamsMode::TeamWorkspace;
    }

    public function equals(self $other): bool
    {
        return $this->mode === $other->mode && $this->teamId === $other->teamId;
    }
}
