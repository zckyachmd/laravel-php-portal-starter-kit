<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

final class ChatSettings extends Settings
{
    public bool $enabled;

    public bool $dm_enabled;

    public bool $team_channels_enabled;

    public string $recipient_policy;

    public int $message_max_characters;

    public int $account_messages_per_minute;

    public int $conversation_messages_per_minute;

    public int $channel_max_participants;

    public int $team_max_channels;

    public int $message_max_mentions;

    public int $edit_window_minutes;

    public bool $author_delete_enabled;

    public bool $markdown_enabled;

    public bool $links_enabled;

    public int $retention_days;

    public bool $push_allowed;

    public bool $email_allowed;

    public string $notification_category;

    public bool $oversight_enabled;

    public static function group(): string
    {
        return 'chat';
    }
}
