<?php

namespace App\Settings;

use Spatie\LaravelSettings\Settings;

/** Team chat space policy. The historical channels flag is retained; ChatSettings owns the active channel gate. */
final class ChatSpacesSettings extends Settings
{
    public bool $channels_enabled;

    public bool $private_groups_enabled;

    public int $max_private_groups;

    public int $invitation_expiry_days;

    public static function group(): string
    {
        return 'chat_spaces';
    }
}
