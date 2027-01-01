<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;

/** Reserved definitions only. Not added to bootstrap, roles, session projection or AddonAdapter. */
final class ChatSpacePermissionCatalog
{
    /** @return list<string> */
    public static function required(TeamsMode $mode, ChatSpaceKind $kind, ChatSpaceCapability $capability): array
    {
        $prefix = ($mode === TeamsMode::TeamWorkspace ? 'team.chat.' : 'chat.').$kind->permissionStem().'.';

        $base = $mode === TeamsMode::TeamWorkspace ? 'team.chat.' : 'chat.';

        return match ($capability) {
            ChatSpaceCapability::View => [$base.'view', $prefix.'view'],
            ChatSpaceCapability::Send => [$base.'view', $base.'send', $prefix.'view', $prefix.'send'],
            ChatSpaceCapability::Create => [$base.'view', $base.'send', $prefix.'view', $prefix.'send', $prefix.'create'],
            ChatSpaceCapability::Manage => [$base.'view', $prefix.'view', $prefix.'manage'],
        };
    }

    public static function delegation(ChatSpaceKind $kind, ChatSpaceCapability $capability): string
    {
        return 'teams.chat.'.$kind->permissionStem().'.'.$capability->value;
    }
}
