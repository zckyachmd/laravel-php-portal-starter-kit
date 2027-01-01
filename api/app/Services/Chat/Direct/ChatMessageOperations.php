<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatMessageOperationAction;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatDirectConversationRow;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use App\Support\Chat\Messaging\ChatCommittedOperation;
use App\Support\Chat\Messaging\ChatOperationId;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use SensitiveParameter;

/** Short-lived, immutable encrypted operation fingerprints under the existing access mutation transaction. */
final class ChatMessageOperations
{
    public function __construct(private readonly ChatKeyRing $keys) {}

    public function replayLocked(
        ChatParticipantIdentity $actor,
        ChatDirectConversationRow $conversation,
        ChatParticipantWindowRecord $author,
        string $operationId,
        ChatMessageOperationAction $action,
        ?string $messageId,
        int $expectedVersion,
        #[SensitiveParameter] ?string $body,
        Carbon $now,
    ): ?ChatCommittedOperation {
        $receipt = DB::table('chat_conversation_message_operations')->useWritePdo()->where('conversation_id', $conversation->id)
            ->where('author_participant_id', $author->participantId)->where('client_operation_id', $operationId)->lockForUpdate()->first();
        if ($receipt === null) {
            return null;
        }
        $result = ChatAdmissionSnapshot::counter($receipt->result_version, false);
        if ($receipt->action !== $action->value || ChatAdmissionSnapshot::counter($receipt->expected_version, true) !== $expectedVersion
            || ChatAdmissionSnapshot::counter($receipt->author_epoch, false) !== $author->window->epoch
            || ($messageId !== null && (string) $receipt->message_id !== $messageId)
            || $now->greaterThanOrEqualTo(Carbon::parse($receipt->expires_at))) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }
        $current = DB::table('chat_conversation_messages')->useWritePdo()->where('conversation_id', $conversation->id)
            ->where('id', $receipt->message_id)->where('author_participant_id', $author->participantId)->lockForUpdate()
            ->first(['id', 'author_epoch', 'sequence', 'version', 'expires_at']);
        if ($current === null || ChatAdmissionSnapshot::counter($current->author_epoch, false) !== $author->window->epoch
            || ChatAdmissionSnapshot::counter($current->version, false) < $result || $now->greaterThanOrEqualTo(Carbon::parse($current->expires_at))) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }
        $sequence = ChatAdmissionSnapshot::counter($current->sequence, false);
        if (! $author->window->contains($sequence) || $sequence > $conversation->lastSequence
            || ! is_string($receipt->encrypted_fingerprint) || ! is_string($receipt->fingerprint_key_version)) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
        }
        $context = ChatCipherContext::messageOperation($actor->scope->mode, $actor->scope->teamId, $conversation->id, (string) $current->id, $author->participantId, $author->window->epoch, $operationId, $action->value, $expectedVersion, $result);
        try {
            $stored = $this->keys->decrypt($context, new ChatEncryptedValue($receipt->encrypted_fingerprint, $receipt->fingerprint_key_version));
            if (! hash_equals($stored, $this->fingerprint($action, $body))) {
                throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
            }
        } catch (ChatCryptoUnavailable) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }

        return new ChatCommittedOperation((string) $current->id, $sequence, $result, $action);
    }

    public function recordLocked(
        ChatParticipantIdentity $actor,
        ChatDirectConversationRow $conversation,
        ChatParticipantWindowRecord $author,
        string $messageId,
        string $operationId,
        ChatMessageOperationAction $action,
        int $expectedVersion,
        int $resultVersion,
        #[SensitiveParameter] ?string $body,
        Carbon $now,
        Carbon $messageExpiresAt,
    ): void {
        $expiresAt = ChatOperationId::validUntil($operationId);
        if ($messageExpiresAt->lessThan($expiresAt)) {
            $expiresAt = $messageExpiresAt;
        }
        if ($expiresAt->timestamp <= $now->timestamp) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }
        $context = ChatCipherContext::messageOperation($actor->scope->mode, $actor->scope->teamId, $conversation->id, $messageId, $author->participantId, $author->window->epoch, $operationId, $action->value, $expectedVersion, $resultVersion);
        try {
            $encrypted = $this->keys->encrypt($context, $this->fingerprint($action, $body));
        } catch (ChatCryptoUnavailable) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
        DB::table('chat_conversation_message_operations')->insert([
            'conversation_id' => $conversation->id,
            'message_id' => $messageId,
            'author_participant_id' => $author->participantId,
            'author_epoch' => $author->window->epoch,
            'client_operation_id' => $operationId,
            'action' => $action->value,
            'expected_version' => $expectedVersion,
            'result_version' => $resultVersion,
            'encrypted_fingerprint' => $encrypted->ciphertext,
            'fingerprint_key_version' => $encrypted->keyVersion,
            'created_at' => $now,
            'expires_at' => $expiresAt,
        ]);
    }

    private function fingerprint(ChatMessageOperationAction $action, #[SensitiveParameter] ?string $body): string
    {
        if (($action === ChatMessageOperationAction::Delete) !== ($body === null)) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }

        // The digest is never stored unencrypted. Native AEAD binds it to the exact operation.
        return hash('sha256', $action->value."\0".($body ?? ''));
    }
}
