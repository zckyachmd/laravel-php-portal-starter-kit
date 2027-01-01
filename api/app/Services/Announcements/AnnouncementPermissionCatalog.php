<?php

namespace App\Services\Announcements;

/** Product keys; runtime registration and exact grants are separate authorities. */
final class AnnouncementPermissionCatalog
{
    public const SETTINGS = [
        'settings.announcements.view' => [],
        'settings.announcements.manage' => ['settings.announcements.view'],
        'settings.announcements.activate' => ['settings.announcements.view'],
    ];

    public const APPLICATION = [
        'announcements.view' => [],
        'announcements.manage' => ['announcements.view'],
        'announcements.publish' => ['announcements.manage'],
        'announcements.archive' => ['announcements.manage'],
        'announcements.readers.export' => ['announcements.readers.view'],
        'announcements.readers.view' => ['announcements.manage'],
        'announcements.delivery.view' => ['announcements.view'],
    ];

    public const TEAM = [
        'team.announcements.view' => [],
        'team.announcements.manage' => ['team.announcements.view'],
        'team.announcements.publish' => ['team.announcements.manage'],
        'team.announcements.archive' => ['team.announcements.manage'],
        'team.announcements.readers.export' => ['team.announcements.readers.view'],
        'team.announcements.readers.view' => ['team.announcements.manage'],
        'team.announcements.delivery.view' => ['team.announcements.view'],
    ];
}
