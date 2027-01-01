<?php

namespace App\Enums\Announcements;

enum AnnouncementEvent: string
{
    case DraftCreated = 'draft.created';
    case DraftUpdated = 'draft.updated';
    case Published = 'published';
    case Archived = 'archived';
}
