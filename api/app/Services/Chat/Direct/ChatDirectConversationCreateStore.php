<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Installation\InstallationProfile;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatDirectPair;
use App\Support\Chat\Messaging\ChatDirectConversationReceipt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use LogicException;

/** Internal pair-creation primitive. Caller holds access lock and separately verified both identities/capabilities. */
final class ChatDirectConversationCreateStore
{
    public function __construct(private readonly InstallationProfile $profile, private readonly ChatParticipantWindows $windows) {}

    public function createLocked(ChatParticipantIdentity $actor, ChatParticipantIdentity $peer): ChatDirectConversationReceipt
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat creation requires a transaction.');
        }
        if (! $actor->scope->equals($peer->scope) || $this->profile->verifyMarker() !== $actor->scope->mode) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        try {
            [$first, $second] = ChatDirectPair::canonical($actor->scope, $actor->id, $peer->id);
        } catch (InvalidArgumentException) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $team = $actor->scope->mode === TeamsMode::TeamWorkspace;
        $query = DB::table('chat_conversations')->useWritePdo()->where('kind', 'direct');
        $pair = $team
            ? ['team_id' => $actor->scope->teamId, 'direct_first_membership_id' => $first, 'direct_second_membership_id' => $second]
            : ['direct_first_user_id' => $first, 'direct_second_user_id' => $second];
        $existing = $query->where($pair)->lockForUpdate()->first(['id', 'archived_at']);
        if ($existing !== null) {
            if ($existing->archived_at !== null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            // Existing pair is never a new grant. An incomplete, closed or stale row requires
            // explicit separately authorized re-admission; creation cannot restore old history.
            $own = $this->currentExistingLocked($actor, (string) $existing->id);
            $this->currentExistingLocked($peer, (string) $existing->id);

            return new ChatDirectConversationReceipt((string) $existing->id, $own->participantId, $own->window->epoch, false);
        }
        $id = (string) Str::uuid7();
        $now = now();
        DB::table('chat_conversations')->insert([
            ...$pair,
            ...($team ? ['created_by_membership_id' => $actor->id] : ['created_by_user_id' => $actor->id]),
            'id' => $id,
            'kind' => 'direct',
            'version' => 1,
            'last_sequence' => 0,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        // Only a wholly new pair has no prior window. Both start prospectively at sequence 0
        // after the caller verified current peer eligibility. No old history can be admitted.
        $own = $this->windows->admitDirectLocked($actor, $id);
        $this->windows->admitDirectLocked($peer, $id);

        return new ChatDirectConversationReceipt($id, $own->participantId, $own->window->epoch, true);
    }

    private function currentExistingLocked(ChatParticipantIdentity $identity, string $conversationId): ChatParticipantWindowRecord
    {
        $query = DB::table('chat_conversation_participants')->useWritePdo()->where('conversation_id', $conversationId);
        if ($identity->scope->mode === TeamsMode::TeamWorkspace) {
            $query->where('team_id', $identity->scope->teamId)->where('membership_id', $identity->id);
        } else {
            $query->where('user_id', $identity->id);
        }
        $row = $query->whereNull('left_at')->lockForUpdate()->first(['epoch']);
        if ($row === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ContinuityUnproven);
        }

        return $this->windows->currentDirectLocked($identity, $conversationId, ChatAdmissionSnapshot::counter($row->epoch, false));
    }
}
