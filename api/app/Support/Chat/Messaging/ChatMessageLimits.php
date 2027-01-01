<?php

namespace App\Support\Chat\Messaging;

use App\Enums\Chat\ChatMessageWriteDenial;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Settings\ChatSettings;

/** Exact current server policy, not caller-provided settings in a request. */
final readonly class ChatMessageLimits
{
    public function __construct(
        public int $characters,
        public int $accountPerMinute,
        public int $conversationPerMinute,
        public int $retentionDays,
    ) {
        if ($characters < 256 || $characters > 8000 || $accountPerMinute < 5 || $accountPerMinute > 60
            || $conversationPerMinute < 3 || $conversationPerMinute > 30 || $conversationPerMinute > $accountPerMinute
            || $retentionDays < 7 || $retentionDays > 365) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
    }

    public static function fromPolicy(ChatSettings $policy): self
    {
        if (! $policy->enabled || ! $policy->dm_enabled || $policy->recipient_policy !== 'all_eligible') {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }

        return new self($policy->message_max_characters, $policy->account_messages_per_minute, $policy->conversation_messages_per_minute, $policy->retention_days);
    }
}
