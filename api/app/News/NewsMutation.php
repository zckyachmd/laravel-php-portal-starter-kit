<?php

namespace App\News;

enum NewsMutation: string
{
    case Manage = 'manage';
    case Publish = 'publish';
    case Archive = 'archive';
}
