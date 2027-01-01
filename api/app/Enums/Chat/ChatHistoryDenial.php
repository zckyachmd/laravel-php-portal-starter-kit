<?php

namespace App\Enums\Chat;

enum ChatHistoryDenial: string
{
    case Unavailable = 'unavailable';
    case InvalidCursor = 'invalid_cursor';
    case InvalidPage = 'invalid_page';
    case InvalidRecord = 'invalid_record';
}
