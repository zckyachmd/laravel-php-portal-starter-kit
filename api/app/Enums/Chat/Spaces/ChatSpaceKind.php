<?php

namespace App\Enums\Chat\Spaces;

/** A space is distinct from the deployed direct-conversation row model. */
enum ChatSpaceKind: string
{
    case Channel = 'channel';
    case PrivateGroup = 'private_group';

    public function permissionStem(): string
    {
        return match ($this) {
            self::Channel => 'channels',
            self::PrivateGroup => 'groups',
        };
    }
}
