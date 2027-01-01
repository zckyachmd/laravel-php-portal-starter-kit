<?php

namespace App\Enums\Announcements;

enum AnnouncementScope: string
{
    case Global = 'global';
    case Teams = 'teams';
}
