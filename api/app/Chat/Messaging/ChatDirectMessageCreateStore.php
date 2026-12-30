<?php

namespace App\Chat\Messaging;

use App\Chat\Admission\ChatAdmissionDenial;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatAdmissionSnapshot;
use App\Chat\Admission\ChatParticipantIdentity;
use App\Chat\Admission\ChatParticipantWindowRecord;
use App\Chat\Admission\ChatParticipantWindows;
use App\Chat\ChatDirectConversationQuery;
use App\Chat\ChatDirectConversationRow;
use App\Chat\ChatMessageText;
use App\Chat\ChatParticipantWindow;
use App\Chat\Crypto\ChatCipherContext;
use App\Chat\Crypto\ChatCryptoUnavailable;
use App\Chat\Crypto\ChatEncryptedValue;
use App\Chat\Crypto\ChatKeyRing;
use App\Installation\TeamsMode;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use SensitiveParameter;
use stdClass;

/**
 * Internal transaction primitive; caller must have exact current sender and recipient policy
 * authority, key readiness, and AccessMutationLock. No route, notification or content response.
 */
final class ChatDirectMessageCreateStore
{
    public function __construct(
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatKeyRing $keys,
    ) {}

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
        $existing = DB::table('chat_messages')->useWritePdo()->where('conversation_id', $conversation->id)
            ->where('author_participant_id', $author->participantId)->where('client_operation_id', $operationId)->lockForUpdate()
            ->first(['id', 'author_epoch', 'sequence', 'version', 'state', 'encrypted_body', 'body_key_version', 'expires_at']);
        if ($existing !== null) {
            return $this->replay($actor, $conversation, $author, $existing, $body, $now);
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
            'expires_at' => $now->copy()->addDays($limits->retentionDays),
        ]);

        return new ChatMessageReceipt($messageId, $sequence, false);
    }

    private function replay(
        ChatParticipantIdentity $actor,
        ChatDirectConversationRow $conversation,
        ChatParticipantWindowRecord $author,
        stdClass $row,
        #[SensitiveParameter] string $body,
        Carbon $now,
    ): ChatMessageReceipt {
        $sequence = ChatAdmissionSnapshot::counter($row->sequence, false);
        if (ChatAdmissionSnapshot::counter($row->author_epoch, false) !== $author->window->epoch
            || ChatAdmissionSnapshot::counter($row->version, false) !== 1 || $row->state !== 'active'
            || ! $author->window->contains($sequence) || $sequence > $conversation->lastSequence
            || $now->greaterThanOrEqualTo(Carbon::parse($row->expires_at))
            || ! is_string($row->encrypted_body) || ! is_string($row->body_key_version)) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }
        $context = ChatCipherContext::message($actor->scope->mode, $actor->scope->teamId, $conversation->id, (string) $row->id, $author->participantId, $author->window->epoch, $sequence, 1);
        try {
            // Create-only retry: verify the exact still-current v1 plaintext in memory; do not
            // persist a body digest or return content. Edits/deletions are not supported here.
            $stored = $this->keys->decrypt($context, new ChatEncryptedValue($row->encrypted_body, $row->body_key_version));
            if (! hash_equals($stored, $body)) {
                throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
            }
        } catch (ChatCryptoUnavailable) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }

        return new ChatMessageReceipt((string) $row->id, $sequence, true);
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
