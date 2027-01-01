<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatMessageOperationAction;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\ChatAccountMessageBudget;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\ChatMessageText;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Messaging\ChatMessageLimits;
use App\Support\Chat\Messaging\ChatMessageMutationPolicy;
use App\Support\Chat\Messaging\ChatMessageMutationReceipt;
use App\Support\Chat\Messaging\ChatMessageReceipt;
use App\Support\Chat\Messaging\ChatOperationId;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use SensitiveParameter;
use Throwable;

/** Current own member send/edit/delete; no moderator bypass, notice delivery or broad realtime. */
final class ChatSpaceMessageWriter
{
    public function __construct(private readonly ChatSpaceMessageAccess $access, private readonly RuntimeSettings $runtime, private readonly ChatKeySource $keys, private readonly ChatAccountMessageBudget $budget, private readonly ChatSpaceRealtime $realtime, private readonly ChatSpaceNotices $notices) {}

    public function send(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $id, int $epoch, string $operationId, #[SensitiveParameter] string $body): ChatMessageReceipt
    {
        try {
            return DB::transaction(function () use ($request, $scope, $kind, $id, $epoch, $operationId, $body): ChatMessageReceipt {
                AccessMutationLock::acquire();
                [$actor, $space, $author] = $this->access->locked($request, $scope, $kind, $id, $epoch, ChatSpaceCapability::Send);
                $now = now();
                $operationId = ChatOperationId::validate($operationId, $now->getTimestampMs());
                $policy = $this->runtime->read(ChatSettings::class);
                $limits = new ChatMessageLimits($policy->message_max_characters, $policy->account_messages_per_minute, $policy->conversation_messages_per_minute, $policy->retention_days);
                $this->validateBody($body, $limits->characters);
                $ring = $this->keys->ring() ?? throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
                $operations = new ChatSpaceMessageOperations($ring);
                $replay = $operations->replayLocked($actor, $kind, $space, $author, $operationId, ChatMessageOperationAction::Create, null, 0, $body, $now);
                if ($replay !== null) {
                    return new ChatMessageReceipt($replay->messageId, $replay->sequence, true);
                }
                if (DB::table('chat_space_messages')->useWritePdo()->where('space_id', $id)->where('author_participant_id', $author->participantId)->where('client_operation_id', $operationId)->exists()) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
                }
                $since = $now->copy()->subMinute();
                if (DB::table('chat_space_messages')->useWritePdo()->where('space_id', $id)->where('author_participant_id', $author->participantId)->where('created_at', '>=', $since)->offset($limits->conversationPerMinute - 1)->limit(1)->exists()) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::RateLimited);
                }
                $this->budget->requireAvailableLocked($actor, $limits->accountPerMinute, $since);
                $last = ChatAdmissionSnapshot::counter($space->last_sequence, true);
                if ($last >= ChatParticipantWindow::MAX_SEQUENCE) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::SequenceUnavailable);
                }
                $sequence = $last + 1;
                $message = (string) Str::uuid7($now);
                $context = ChatCipherContext::spaceMessage($scope->mode, $scope->teamId, $kind, $id, $message, $author->participantId, $epoch, $sequence, 1);
                $encrypted = $ring->encrypt($context, $body);
                if (DB::table('chat_spaces')->where('id', $id)->where('team_id', $scope->teamId)->whereNull('archived_at')->where('last_sequence', $last)->update(['last_sequence' => $sequence, 'updated_at' => $now]) !== 1) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::SequenceUnavailable);
                }
                $expires = $now->copy()->addDays($limits->retentionDays);
                DB::table('chat_space_messages')->insert(['id' => $message, 'space_id' => $id, 'author_participant_id' => $author->participantId, 'author_epoch' => $epoch, 'client_operation_id' => $operationId, 'sequence' => $sequence, 'version' => 1, 'state' => 'active', 'encrypted_body' => $encrypted->ciphertext, 'body_key_version' => $encrypted->keyVersion, 'expires_at' => $expires, 'created_at' => $now, 'updated_at' => $now]);
                $operations->recordLocked($actor, $kind, $space, $author, $message, $operationId, ChatMessageOperationAction::Create, 0, 1, $body, $now, $expires);

                $this->notices->recordLocked($actor, $kind, $space, $message, $epoch, $sequence);
                $this->realtime->afterCommit($actor, $kind, $id, $message, $epoch, $sequence, 1, 'active');

                return new ChatMessageReceipt($message, $sequence, false);
            });
        } catch (ChatAdmissionDenied|ChatMessageWriteDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
    }

    public function mutate(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $id, string $message, int $epoch, int $expected, string $operationId, #[SensitiveParameter] ?string $body): ChatMessageMutationReceipt
    {
        try {
            return DB::transaction(function () use ($request, $scope, $kind, $id, $message, $epoch, $expected, $operationId, $body): ChatMessageMutationReceipt {
                AccessMutationLock::acquire();
                [$actor, $space, $author] = $this->access->locked($request, $scope, $kind, $id, $epoch, ChatSpaceCapability::Send);
                $now = now();
                $operationId = ChatOperationId::validate($operationId, $now->getTimestampMs());
                if (! Str::isUuid($message) || $expected < 1 || $expected >= ChatParticipantWindow::MAX_SEQUENCE) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
                }
                $settings = $this->runtime->read(ChatSettings::class);
                $policy = new ChatMessageMutationPolicy($settings->message_max_characters, $settings->edit_window_minutes, $settings->author_delete_enabled);
                $action = $body === null ? ChatMessageOperationAction::Delete : ChatMessageOperationAction::Edit;
                if ($body !== null) {
                    $this->validateBody($body, $policy->characters);
                } elseif (! $policy->authorDeleteEnabled) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::ActionUnavailable);
                }
                $ring = $this->keys->ring() ?? throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
                $operations = new ChatSpaceMessageOperations($ring);
                $replay = $operations->replayLocked($actor, $kind, $space, $author, $operationId, $action, $message, $expected, $body, $now);
                $state = $body === null ? 'deleted' : 'active';
                if ($replay !== null) {
                    return new ChatMessageMutationReceipt($replay->messageId, $replay->resultVersion, $state, true);
                }
                if (DB::table('chat_space_messages')->useWritePdo()->where('space_id', $id)->where('author_participant_id', $author->participantId)->where('client_operation_id', $operationId)->exists()) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
                }
                $query = DB::table('chat_space_messages')->useWritePdo()->where('space_id', $id)->where('id', $message)->where('author_participant_id', $author->participantId);
                $row = (clone $query)->lockForUpdate()->first();
                if ($row === null || ChatAdmissionSnapshot::counter($row->author_epoch, false) !== $epoch) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
                $sequence = ChatAdmissionSnapshot::counter($row->sequence, false);
                $expires = Carbon::parse($row->expires_at);
                if (! $author->window->contains($sequence) || $sequence > (int) $space->last_sequence || $expires->lessThanOrEqualTo($now)) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
                if ($row->state !== 'active' || (int) $row->version !== $expected) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
                }
                $created = Carbon::parse($row->created_at);
                if ($created->greaterThan($now) || ($body !== null && $now->greaterThanOrEqualTo($created->copy()->addMinutes($policy->editMinutes)))) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::ActionUnavailable);
                }
                $version = $expected + 1;
                if ($body !== null) {
                    $context = ChatCipherContext::spaceMessage($scope->mode, $scope->teamId, $kind, $id, $message, $author->participantId, $epoch, $sequence, $version);
                    $encrypted = $ring->encrypt($context, $body);
                    $values = ['encrypted_body' => $encrypted->ciphertext, 'body_key_version' => $encrypted->keyVersion, 'edited_at' => $now];
                } else {
                    $values = ['state' => 'deleted', 'encrypted_body' => null, 'body_key_version' => null, 'deleted_at' => $now];
                }
                if ($query->where('state', 'active')->where('author_epoch', $epoch)->where('version', $expected)->where('expires_at', '>', $now)->update([...$values, 'version' => $version, 'updated_at' => $now]) !== 1) {
                    throw new ChatMessageWriteDenied(ChatMessageWriteDenial::OperationConflict);
                }
                $operations->recordLocked($actor, $kind, $space, $author, $message, $operationId, $action, $expected, $version, $body, $now, $expires);

                $this->realtime->afterCommit($actor, $kind, $id, $message, $epoch, $sequence, $version, $state);

                return new ChatMessageMutationReceipt($message, $version, $state, false);
            });
        } catch (ChatAdmissionDenied|ChatMessageWriteDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
    }

    private function validateBody(#[SensitiveParameter] string $body, int $limit): void
    {
        try {
            ChatMessageText::validate($body, $limit);
        } catch (InvalidArgumentException) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::InvalidInput);
        }
    }
}
