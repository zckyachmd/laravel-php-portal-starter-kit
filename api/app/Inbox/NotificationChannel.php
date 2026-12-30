<?php

namespace App\Inbox;

enum NotificationChannel: string
{
    case InApp = 'in_app';
    case BrowserPush = 'browser_push';
}
