<?php

namespace App\Enums\Chat;

enum ChatMessageOperationAction: string
{
    case Create = 'create';
    case Edit = 'edit';
    case Delete = 'delete';
}
