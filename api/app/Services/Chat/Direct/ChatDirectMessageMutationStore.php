<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatMessageOperationAction;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatMessageText;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Messaging\ChatMessageMutationPolicy;
use App\Support\Chat\Messaging\ChatMessageMutationReceipt;
use App\Support\Chat\Messaging\ChatOperationId;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use SensitiveParameter;

/** Internal own-message mutation only, under shared access lock and trusted current-authority caller. */
final class ChatDirectMessageMutationStore
{
    private readonly ChatMessageOperations $operations;

    public function __construct(
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatKeyRing $keys,
    ) {
        $this->operations = new ChatMessageOperations($keys);
    }

    public function editLocked(ChatParticipantIdentity $actor, string $conversationId, string $messageId, int $epoch, int $peerEpoch, int $expectedVersion, string $operationId, #[SensitiveParameter] string $body, ChatMessageMutationPolicy $policy): ChatMessageMutationReceipt
    {
        return $this->mutateLocked($actor, $conversationId, $messageId, $epoch, $peerEpoch, $expectedVersion, $operationId, ChatMessageOperationAction::Edit, $body, $policy);
    }

    public function deleteLocked(ChatParticipantIdentity $actor, string $conversationId, string $messageId, int $epoch, int $expectedVersion, string $operationId, ChatMessageMutationPolicy $policy): ChatMessageMutationReceipt
    {
        return $this->mutateLocked($actor, $conversationId, $messageId, $epoch, null, $expectedVersion, $operationId, ChatMessageOperationAction::Delete, null, $policy);
    }

    private function mutateLocked(ChatParticipantIdentity $actor, string $conversationId, string $messageId, int $epoch, ?int $peerEpoch, int $expectedVersion, string $operationId, ChatMessageOperationAction $action, #[SensitiveParameter] ?string $body, ChatMessageMutationPolicy $policy): ChatMessageMutationReceipt
    {
        if (! Str::isUuid($messageId) || $expectedVersion < 1 || $expectedVersion >= ChatParticipantWindow::MAX_SEQUENCE) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }
        $messageId = strtolower($messageId);
        $now = now();
        $operationId = ChatOperationId::validate($operationId, $now->getTimestampMs());
        if ($action === ChatMessageOperationAction::Edit) {
            if ($policy->editMinutes === 0 || $body === null || $peerEpoch === null) {
                throw new ChatMessageWriteDenied(ChatMessageWriteDenial::ActionUnavailable);
            }
            try {
                ChatMessageText::validate($body, $policy->characters);
            } catch (InvalidArgumentException) {
                throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
            }
        } elseif ($action !== ChatMessageOperationAction::Delete || ! $policy->authorDeleteEnabled || $body !== null) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::ActionUnavailable);
        }
        $conversation = $this->conversations->lock($actor, $conversationId);
        $author = $this->windows->currentDirectLocked($actor, $conversation->id, $epoch);
        if ($peerEpoch !== null) {
            $this->windows->currentDirectLocked($conversation->peer, $conversation->id, $peerEpoch);
        }
        $replay = $this->operations->replayLocked($actor, $conversation, $author, $operationId, $action, $messageId, $expectedVersion, $body, $now);
        $state = $action === ChatMessageOperationAction::Delete ? 'deleted' : 'active';
        if ($replay !== null) {
            return new ChatMessageMutationReceipt($replay->messageId, $replay->resultVersion, $state, true);
        }
        if (DB::table('chat_conversation_messages')->useWritePdo()->where('conversation_id', $conversation->id)
            ->where('author_participant_id', $author->participantId)->where('client_operation_id', $operationId)->exists()) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }
        $query = DB::table('chat_conversation_messages')->useWritePdo()->where('conversation_id', $conversation->id)->where('id', $messageId)->where('author_participant_id', $author->participantId);
        $row = (clone $query)->lockForUpdate()->first(['author_epoch', 'sequence', 'version', 'state', 'created_at', 'expires_at']);
        if ($row === null || ChatAdmissionSnapshot::counter($row->author_epoch, false) !== $author->window->epoch) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $sequence = ChatAdmissionSnapshot::counter($row->sequence, false);
        $expiresAt = Carbon::parse($row->expires_at);
        if (! $author->window->contains($sequence) || $sequence > $conversation->lastSequence || $expiresAt->lessThanOrEqualTo($now)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        if ($row->state !== 'active' || ChatAdmissionSnapshot::counter($row->version, false) !== $expectedVersion) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }
        $createdAt = Carbon::parse($row->created_at);
        if ($createdAt->greaterThan($now) || ($action === ChatMessageOperationAction::Edit && $now->greaterThanOrEqualTo($createdAt->copy()->addMinutes($policy->editMinutes)))) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::ActionUnavailable);
        }
        $version = $expectedVersion + 1;
        if ($action === ChatMessageOperationAction::Edit) {
            $context = ChatCipherContext::message($actor->scope->mode, $actor->scope->teamId, $conversation->id, $messageId, $author->participantId, $author->window->epoch, $sequence, $version);
            try {
                $encrypted = $this->keys->encrypt($context, $body);
            } catch (ChatCryptoUnavailable) {
                throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
            }
            $changes = ['encrypted_body' => $encrypted->ciphertext, 'body_key_version' => $encrypted->keyVersion, 'edited_at' => $now];
        } else {
            $changes = ['state' => 'deleted', 'encrypted_body' => null, 'body_key_version' => null, 'deleted_at' => $now];
        }
        if ($query->where('state', 'active')->where('author_epoch', $author->window->epoch)->where('version', $expectedVersion)->where('expires_at', '>', $now)->update([
            ...$changes, 'version' => $version, 'updated_at' => $now,
        ]) !== 1) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }
        $this->operations->recordLocked($actor, $conversation, $author, $messageId, $operationId, $action, $expectedVersion, $version, $body, $now, $expiresAt);

        return new ChatMessageMutationReceipt($messageId, $version, $state, false);
    }
}
