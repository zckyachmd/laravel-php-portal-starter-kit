<?php

namespace App\Enums\Notifications;

enum NotificationChannel: string
{
    case InApp = 'in_app';
    case BrowserPush = 'browser_push';
    case Email = 'email';
}
