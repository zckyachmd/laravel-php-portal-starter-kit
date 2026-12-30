<?php

namespace App\Chat\Messaging;

enum ChatHistoryDenial: string
{
    case Unavailable = 'unavailable';
    case InvalidCursor = 'invalid_cursor';
    case InvalidPage = 'invalid_page';
    case InvalidRecord = 'invalid_record';
}
