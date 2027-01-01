<?php

namespace App\Enums\Chat\Spaces;

enum ChatSpaceEvent: string
{
    case Created = 'created';
    case Renamed = 'renamed';
    case Joined = 'joined';
    case Left = 'left';
    case InviteIssued = 'invite.issued';
    case InviteAccepted = 'invite.accepted';
    case InviteDeclined = 'invite.declined';
    case InviteRevoked = 'invite.revoked';
    case ManagerTransferred = 'manager.transferred';
    case MemberRemoved = 'member.removed';
    case Archived = 'archived';
}
