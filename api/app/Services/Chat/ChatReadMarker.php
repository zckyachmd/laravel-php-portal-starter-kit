<?php

namespace App\Services\Chat;

use App\Enums\Chat\ChatConversationKind;
use App\Enums\Chat\ChatHistoryDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Spaces\ChatSpaceMessageAccess;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ChatReadMarker
{
    public function __construct(
        private readonly ChatCurrentAuthority $authority,
        private readonly ChatDirectConversationQuery $directRooms,
        private readonly ChatParticipantWindows $windows,
        private readonly ChatSpaceMessageAccess $spaces,
    ) {}

    public function direct(Request $request, ChatScope $scope, string $id, int $epoch, string $message, int $sequence): int
    {
        return DB::transaction(function () use ($request, $scope, $id, $epoch, $message, $sequence): int {
            AccessMutationLock::acquire();
            $actor = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);
            $room = $this->directRooms->lock($actor, $id);
            $own = $this->windows->currentDirectLocked($actor, $id, $epoch);

            return $this->advance($scope, false, $id, $own, $room->lastSequence, $message, $sequence);
        });
    }

    public function space(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $id, int $epoch, string $message, int $sequence): int
    {
        return DB::transaction(function () use ($request, $scope, $kind, $id, $epoch, $message, $sequence): int {
            AccessMutationLock::acquire();
            [, $room, $own] = $this->spaces->locked($request, $scope, $kind, $id, $epoch, ChatSpaceCapability::View);

            return $this->advance($scope, true, $id, $own, (int) $room->last_sequence, $message, $sequence);
        });
    }

    private function advance(ChatScope $scope, bool $space, string $id, ChatParticipantWindowRecord $own, int $high, string $message, int $sequence): int
    {
        if (! $own->window->contains($sequence) || $sequence > $high) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
        }
        $participants = $space ? 'chat_space_participants' : 'chat_conversation_participants';
        $rooms = $space ? 'chat_spaces' : 'chat_conversations';
        $foreign = $space ? 'space_id' : 'conversation_id';
        // Exact persisted message identity and visibility are checked without decrypting the body.
        $target = ChatRecentState::visible($scope, $space)->join($participants.' as own', 'own.'.$foreign, '=', 'recent_message.'.$foreign)
            ->join($rooms.' as room', 'room.id', '=', 'own.'.$foreign)
            ->where('own.id', $own->participantId)->where('own.'.$foreign, $id)
            ->where('recent_message.id', $message)->where('recent_message.sequence', $sequence)->exists();
        if (! $target) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
        }
        if ($sequence <= $own->window->lastReadSequence) {
            return $own->window->lastReadSequence;
        }
        $next = $own->window->advanceRead($sequence, $high);
        $changed = DB::table($participants)->where('id', $own->participantId)->where($foreign, $id)
            ->where('epoch', $own->window->epoch)->whereNull('left_at')->where('last_read_sequence', $own->window->lastReadSequence)
            ->update(['last_read_sequence' => $next->lastReadSequence, 'updated_at' => now()]);
        if ($changed !== 1) {
            throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
        }

        return $next->lastReadSequence;
    }
}
