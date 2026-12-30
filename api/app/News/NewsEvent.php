<?php

namespace App\News;

enum NewsEvent: string
{
    case DraftCreated = 'draft.created';
    case DraftUpdated = 'draft.updated';
    case Published = 'published';
    case Archived = 'archived';
}
