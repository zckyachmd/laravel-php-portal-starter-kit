<?php

namespace App\Enums\Announcements;

enum AnnouncementMutation: string
{
    case Manage = 'manage';
    case Publish = 'publish';
    case Archive = 'archive';
}
