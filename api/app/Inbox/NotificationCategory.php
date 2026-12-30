<?php

namespace App\Inbox;

enum NotificationCategory: string
{
    case AccountSecurity = 'account_security';
    case ExportJobs = 'export_jobs';
    case Announcements = 'announcements';
}
