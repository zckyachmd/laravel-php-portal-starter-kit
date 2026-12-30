<?php

namespace App\Chat\Messaging;

enum ChatMessageOperationAction: string
{
    case Create = 'create';
    case Edit = 'edit';
    case Delete = 'delete';
}
