<?php

namespace App\Chat;

use App\Chat\Admission\ChatAdmissionDenial;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatAdmissionSnapshot;
use App\Chat\Admission\ChatParticipantIdentity;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use LogicException;

/** Record identity only. Caller already obtained current authority and the shared access lock. */
final class ChatDirectConversationQuery
{
    public function __construct(private readonly InstallationProfile $profile) {}

    public function lock(ChatParticipantIdentity $actor, string $conversationId, bool $requireActive = true): ChatDirectConversationRow
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat messaging requires a transaction.');
        }
        $scope = $actor->scope;
        if ($this->profile->verifyMarker() !== $scope->mode || ! Str::isUuid($conversationId)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $team = $scope->mode === TeamsMode::TeamWorkspace;
        $query = DB::table('chat_conversations')->useWritePdo()->where('id', $conversationId)->where('kind', 'direct');
        if ($requireActive) {
            $query->whereNull('archived_at');
        }
        if ($team) {
            $query->where('team_id', $scope->teamId);
        }
        $first = $team ? 'direct_first_membership_id' : 'direct_first_user_id';
        $second = $team ? 'direct_second_membership_id' : 'direct_second_user_id';
        $row = $query->lockForUpdate()->first(['id', 'last_sequence', $first, $second]);
        if ($row === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $pair = [(string) $row->{$first}, (string) $row->{$second}];
        try {
            $canonical = ChatDirectPair::canonical($scope, $pair[0], $pair[1]);
        } catch (InvalidArgumentException) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        if ($pair !== $canonical || ! in_array($actor->id, $canonical, true)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $peer = $canonical[0] === $actor->id ? $canonical[1] : $canonical[0];

        return new ChatDirectConversationRow((string) $row->id, new ChatParticipantIdentity($scope, $peer), ChatAdmissionSnapshot::counter($row->last_sequence, true));
    }
}
