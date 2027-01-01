<?php

namespace App\Enums\Chat\Spaces;

enum ChatSpaceCapability: string
{
    case View = 'view';
    case Send = 'send';
    case Create = 'create';
    case Manage = 'manage';
}
