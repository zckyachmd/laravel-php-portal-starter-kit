<?php

namespace App\Enums\Notifications;

enum NotificationCategory: string
{
    case AccountSecurity = 'account_security';
    case ExportJobs = 'export_jobs';
    case Chat = 'chat';
    case Announcements = 'announcements';
}
