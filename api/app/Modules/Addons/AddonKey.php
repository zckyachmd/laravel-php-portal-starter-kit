<?php

namespace App\Modules\Addons;

enum AddonKey: string
{
    case News = 'announcements';
    case Chat = 'chat';

    public function settingsPermission(string $action): string
    {
        return 'settings.'.$this->value.'.'.$action;
    }

    public function settingsRouteKey(): string
    {
        return match ($this) {
            self::News => 'settings-modules-news',
            self::Chat => 'settings-modules-chat',
        };
    }
}
