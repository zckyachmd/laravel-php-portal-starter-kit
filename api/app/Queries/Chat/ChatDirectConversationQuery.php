<?php

namespace App\Queries\Chat;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\ChatConversation;
use App\Services\Installation\InstallationProfile;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatDirectConversationRow;
use App\Support\Chat\ChatDirectPair;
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
        $query = ChatConversation::query()->useWritePdo()->where('id', $conversationId)->direct();
        if ($requireActive) {
            $query->active();
        }
        if ($team) {
            $query->inTeam($scope->teamId);
        }
        $first = $team ? 'direct_first_membership_id' : 'direct_first_user_id';
        $second = $team ? 'direct_second_membership_id' : 'direct_second_user_id';
        $row = $query->toBase()->lockForUpdate()->first(['id', 'last_sequence', $first, $second]);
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
