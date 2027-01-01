<?php

namespace App\Support\Chat\Messaging;

use App\Enums\Chat\ChatMessageWriteDenial;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Settings\ChatSettings;

final readonly class ChatMessageMutationPolicy
{
    public function __construct(public int $characters, public int $editMinutes, public bool $authorDeleteEnabled)
    {
        if ($characters < 256 || $characters > 8000 || $editMinutes < 0 || $editMinutes > 60) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
    }

    public static function fromPolicy(ChatSettings $policy): self
    {
        if (! $policy->enabled || ! $policy->dm_enabled || $policy->recipient_policy !== 'all_eligible') {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }

        return new self($policy->message_max_characters, $policy->edit_window_minutes, $policy->author_delete_enabled);
    }
}
