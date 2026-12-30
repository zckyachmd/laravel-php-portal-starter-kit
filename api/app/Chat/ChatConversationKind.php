<?php

namespace App\Chat;

enum ChatConversationKind: string
{
    case Direct = 'direct';
    case Channel = 'channel';
}
