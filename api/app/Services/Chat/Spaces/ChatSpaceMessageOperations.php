<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatMessageOperationAction;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use App\Support\Chat\Messaging\ChatCommittedOperation;
use App\Support\Chat\Messaging\ChatOperationId;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use SensitiveParameter;
use stdClass;

/** Exact encrypted short-lived receipts, never storing the old plaintext. */
final class ChatSpaceMessageOperations
{
    public function __construct(private readonly ChatKeyRing $keys) {}

    public function replayLocked(ChatParticipantIdentity $actor, ChatSpaceKind $kind, stdClass $space, ChatParticipantWindowRecord $author, string $operationId, ChatMessageOperationAction $action, ?string $messageId, int $expectedVersion, #[SensitiveParameter] ?string $body, Carbon $now): ?ChatCommittedOperation
    {
        $receipt = DB::table('chat_space_message_operations')->useWritePdo()->where('space_id', $space->id)->where('author_participant_id', $author->participantId)->where('client_operation_id', $operationId)->lockForUpdate()->first();
        if ($receipt === null) {
            return null;
        }
        $result = ChatAdmissionSnapshot::counter($receipt->result_version, false);
        if ($receipt->action !== $action->value || ChatAdmissionSnapshot::counter($receipt->expected_version, true) !== $expectedVersion || ChatAdmissionSnapshot::counter($receipt->author_epoch, false) !== $author->window->epoch || ($messageId !== null && (string) $receipt->message_id !== $messageId) || $now->greaterThanOrEqualTo(Carbon::parse($receipt->expires_at))) {
            $this->conflict();
        }
        $current = DB::table('chat_space_messages')->useWritePdo()->where('space_id', $space->id)->where('id', $receipt->message_id)->where('author_participant_id', $author->participantId)->lockForUpdate()->first(['id', 'author_epoch', 'sequence', 'version', 'expires_at']);
        if ($current === null || ChatAdmissionSnapshot::counter($current->author_epoch, false) !== $author->window->epoch || ChatAdmissionSnapshot::counter($current->version, false) < $result || $now->greaterThanOrEqualTo(Carbon::parse($current->expires_at))) {
            $this->conflict();
        }
        $sequence = ChatAdmissionSnapshot::counter($current->sequence, false);
        if (! $author->window->contains($sequence) || $sequence > (int) $space->last_sequence || ! is_string($receipt->encrypted_fingerprint) || ! is_string($receipt->fingerprint_key_version)) {
            $this->conflict();
        }
        $context = ChatCipherContext::spaceMessageOperation($actor->scope->mode, $actor->scope->teamId, $kind, $space->id, $current->id, $author->participantId, $author->window->epoch, $operationId, $action->value, $expectedVersion, $result);
        $stored = $this->keys->decrypt($context, new ChatEncryptedValue($receipt->encrypted_fingerprint, $receipt->fingerprint_key_version));
        if (! hash_equals($stored, $this->fingerprint($action, $body))) {
            $this->conflict();
        }

        return new ChatCommittedOperation($current->id, $sequence, $result, $action);
    }

    public function recordLocked(ChatParticipantIdentity $actor, ChatSpaceKind $kind, stdClass $space, ChatParticipantWindowRecord $author, string $messageId, string $operationId, ChatMessageOperationAction $action, int $expected, int $result, #[SensitiveParameter] ?string $body, Carbon $now, Carbon $messageExpiry): void
    {
        $expires = ChatOperationId::validUntil($operationId);
        if ($messageExpiry->lessThan($expires)) {
            $expires = $messageExpiry;
        }
        if ($expires->lessThanOrEqualTo($now)) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }
        $context = ChatCipherContext::spaceMessageOperation($actor->scope->mode, $actor->scope->teamId, $kind, $space->id, $messageId, $author->participantId, $author->window->epoch, $operationId, $action->value, $expected, $result);
        $encrypted = $this->keys->encrypt($context, $this->fingerprint($action, $body));
        DB::table('chat_space_message_operations')->insert(['space_id' => $space->id, 'message_id' => $messageId, 'author_participant_id' => $author->participantId, 'author_epoch' => $author->window->epoch, 'client_operation_id' => $operationId, 'action' => $action->value, 'expected_version' => $expected, 'result_version' => $result, 'encrypted_fingerprint' => $encrypted->ciphertext, 'fingerprint_key_version' => $encrypted->keyVersion, 'created_at' => $now, 'expires_at' => $expires]);
    }

    private function fingerprint(ChatMessageOperationAction $action, #[SensitiveParameter] ?string $body): string
    {
        if (($action === ChatMessageOperationAction::Delete) !== ($body === null)) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }

        return hash('sha256', $action->value."\0".($body ?? ''));
    }

    private function conflict(): never
    {
        throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
    }
}
