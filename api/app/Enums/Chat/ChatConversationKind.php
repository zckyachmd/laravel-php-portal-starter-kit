<?php

namespace App\Enums\Chat;

enum ChatConversationKind: string
{
    case Direct = 'direct';
    case Channel = 'channel';
}
