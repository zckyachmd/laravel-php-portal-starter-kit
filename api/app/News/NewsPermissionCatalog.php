<?php

namespace App\News;

/** Reserved product keys. Do not merge into the active catalog or installation grants yet. */
final class NewsPermissionCatalog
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
        'announcements.delivery.view' => ['announcements.view'],
    ];

    public const TEAM = [
        'team.announcements.view' => [],
        'team.announcements.manage' => ['team.announcements.view'],
        'team.announcements.publish' => ['team.announcements.manage'],
        'team.announcements.archive' => ['team.announcements.manage'],
        'team.announcements.delivery.view' => ['team.announcements.view'],
    ];
}
