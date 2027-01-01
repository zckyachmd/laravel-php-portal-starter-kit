<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\Spaces\ChatSpaceEvent;
use App\Enums\Installation\TeamsMode;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;

/** Transactional metadata only. Never accepts a title, message, reason text, invite secret or key. */
final class ChatSpaceAudit
{
    public static function record(ChatParticipantIdentity $actor, string $spaceId, ChatSpaceEvent $event, int $rosterVersion, ?string $targetRef = null): void
    {
        if (DB::transactionLevel() < 1 || ! Str::isUuid($spaceId) || ($targetRef !== null && ! Str::isUuid($targetRef))) {
            throw new LogicException('Invalid chat space audit event.');
        }
        $scope = $actor->scope;
        $identity = $scope->mode === TeamsMode::TeamWorkspace ? ['team_id' => $scope->teamId, 'actor_membership_id' => $actor->id] : ['actor_user_id' => $actor->id];
        DB::table('chat_space_events')->insert([...$identity, 'id' => (string) Str::uuid7(), 'space_id' => $spaceId, 'action' => $event->value, 'roster_version' => $rosterVersion, 'target_ref' => $targetRef, 'created_at' => now()]);
    }
}
