<?php

namespace App\Chat\Messaging;

use App\Chat\Admission\ChatAdmissionDenial;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatParticipantIdentity;
use App\Chat\Admission\ChatParticipantWindowRecord;
use App\Chat\Admission\ChatParticipantWindows;
use App\Chat\ChatDirectConversationQuery;
use App\Chat\ChatDirectConversationRow;
use App\Chat\ChatMessageText;
use App\Chat\ChatParticipantWindow;
use App\Chat\Crypto\ChatCipherContext;
use App\Chat\Crypto\ChatCryptoUnavailable;
use App\Chat\Crypto\ChatKeyRing;
use App\Installation\TeamsMode;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use SensitiveParameter;

/**
 * Internal transaction primitive; caller must have exact current sender and recipient policy
 * authority, key readiness, and AccessMutationLock. No route, notification or content response.
 */
final class ChatDirectMessageCreateStore
{
    private readonly ChatMessageOperations $operations;

    public function __construct(
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatKeyRing $keys,
    ) {
        $this->operations = new ChatMessageOperations($keys);
    }

    public function createLocked(
        ChatParticipantIdentity $actor,
        string $conversationId,
        int $expectedAuthorEpoch,
        int $expectedPeerEpoch,
        string $operationId,
        #[SensitiveParameter] string $body,
        ChatMessageLimits $limits,
    ): ChatMessageReceipt {
        $now = now();
        $operationId = ChatOperationId::validate($operationId, $now->getTimestampMs());
        try {
            ChatMessageText::validate($body, $limits->characters);
        } catch (InvalidArgumentException) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }
        $conversation = $this->conversations->lock($actor, $conversationId);
        $author = $this->windows->currentDirectLocked($actor, $conversation->id, $expectedAuthorEpoch);
        $this->windows->currentDirectLocked($conversation->peer, $conversation->id, $expectedPeerEpoch);
        $replay = $this->operations->replayLocked($actor, $conversation, $author, $operationId, ChatMessageOperationAction::Create, null, 0, $body, $now);
        if ($replay !== null) {
            return new ChatMessageReceipt($replay->messageId, $replay->sequence, true);
        }
        // A missing/expired receipt must not revive an already-used create ID.
        if (DB::table('chat_messages')->useWritePdo()->where('conversation_id', $conversation->id)
            ->where('author_participant_id', $author->participantId)->where('client_operation_id', $operationId)->exists()) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }

        $this->requireRate($actor, $author, $conversation, $limits, $now->copy()->subMinute());
        if ($conversation->lastSequence >= ChatParticipantWindow::MAX_SEQUENCE) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::SequenceUnavailable);
        }
        $sequence = $conversation->lastSequence + 1;
        $messageId = (string) Str::uuid7($now);
        $context = ChatCipherContext::message($actor->scope->mode, $actor->scope->teamId, $conversation->id, $messageId, $author->participantId, $author->window->epoch, $sequence, 1);
        try {
            $encrypted = $this->keys->encrypt($context, $body);
        } catch (ChatCryptoUnavailable) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
        $query = DB::table('chat_conversations')->where('id', $conversation->id)->where('kind', 'direct')->whereNull('archived_at')->where('last_sequence', $conversation->lastSequence);
        if ($actor->scope->mode === TeamsMode::TeamWorkspace) {
            $query->where('team_id', $actor->scope->teamId);
        }
        if ($query->update(['last_sequence' => $sequence, 'updated_at' => $now]) !== 1) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::SequenceUnavailable);
        }
        $expiresAt = $now->copy()->addDays($limits->retentionDays);
        DB::table('chat_messages')->insert([
            'id' => $messageId,
            'conversation_id' => $conversation->id,
            'author_participant_id' => $author->participantId,
            'author_epoch' => $author->window->epoch,
            'client_operation_id' => $operationId,
            'sequence' => $sequence,
            'version' => 1,
            'state' => 'active',
            'encrypted_body' => $encrypted->ciphertext,
            'body_key_version' => $encrypted->keyVersion,
            'created_at' => $now,
            'updated_at' => $now,
            'expires_at' => $expiresAt,
        ]);

        $this->operations->recordLocked($actor, $conversation, $author, $messageId, $operationId, ChatMessageOperationAction::Create, 0, 1, $body, $now, $expiresAt);

        return new ChatMessageReceipt($messageId, $sequence, false);
    }

    private function requireRate(ChatParticipantIdentity $actor, ChatParticipantWindowRecord $author, ChatDirectConversationRow $conversation, ChatMessageLimits $limits, Carbon $since): void
    {
        $conversationRate = DB::table('chat_messages')->useWritePdo()->where('conversation_id', $conversation->id)
            ->where('author_participant_id', $author->participantId)->where('created_at', '>=', $since);
        if ($conversationRate->offset($limits->conversationPerMinute - 1)->limit(1)->exists()) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::RateLimited);
        }
        $accountRate = DB::table('chat_messages as message')->useWritePdo()
            ->join('chat_participants as author', function (JoinClause $join): void {
                $join->on('author.id', '=', 'message.author_participant_id')->on('author.conversation_id', '=', 'message.conversation_id');
            })->where('message.created_at', '>=', $since);
        if ($actor->scope->mode === TeamsMode::TeamWorkspace) {
            $accountId = DB::table('team_memberships')->useWritePdo()->where('id', $actor->id)->where('team_id', $actor->scope->teamId)->where('active', true)->value('user_id');
            if ($accountId === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            // Account budget spans all its conversations and teams, not just this browser or membership.
            $accountRate->join('team_memberships as membership', function (JoinClause $join): void {
                $join->on('membership.id', '=', 'author.membership_id')->on('membership.team_id', '=', 'author.team_id');
            })->where('membership.user_id', $accountId);
        } else {
            $accountRate->where('author.user_id', $actor->id);
        }
        if ($accountRate->offset($limits->accountPerMinute - 1)->limit(1)->exists()) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::RateLimited);
        }
    }
}
