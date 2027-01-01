<?php

namespace App\Queries\Chat;

use App\Enums\Chat\ChatHistoryDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatDirectConversationRow;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use App\Support\Chat\Messaging\ChatHistoryAuthorActions;
use App\Support\Chat\Messaging\ChatHistoryCursor;
use App\Support\Chat\Messaging\ChatHistoryPage;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use SensitiveParameter;
use stdClass;
use Throwable;

/** Internal participant-only projection. No oversight or unrestricted content query. */
final class ChatDirectHistoryStore
{
    public const MAX_PAGE_SIZE = 25;

    public function __construct(
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatKeyRing $keys,
    ) {}

    /** Caller has verified current actor and holds AccessMutationLock for this bounded page. */
    public function readLocked(ChatParticipantIdentity $viewer, string $conversationId, int $expectedEpoch, ?ChatHistoryCursor $cursor, int $pageSize, ?ChatHistoryAuthorActions $actions = null): ChatHistoryPage
    {
        if ($pageSize < 1 || $pageSize > self::MAX_PAGE_SIZE) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidPage);
        }
        $conversation = $this->conversations->lock($viewer, $conversationId);
        $participant = $this->windows->currentDirectLocked($viewer, $conversation->id, $expectedEpoch);
        if ($cursor !== null && ($cursor->conversationId !== $conversation->id
            || $cursor->participantId !== $participant->participantId || $cursor->epoch !== $participant->window->epoch
            || $cursor->beforeSequence <= $participant->window->joinedAfterSequence || $cursor->beforeSequence > $conversation->lastSequence)) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
        }

        // Scope, current authorized viewer window and lifetime are applied before ciphertext retrieval.
        // Join the exact same-conversation author and allow only the immutable canonical pair.
        $query = DB::table('chat_conversation_messages as message')->useWritePdo()
            ->join('chat_conversation_participants as author', function (JoinClause $join): void {
                $join->on('author.id', '=', 'message.author_participant_id')->on('author.conversation_id', '=', 'message.conversation_id');
            })
            ->where('message.conversation_id', $conversation->id)
            ->where('message.sequence', '>', $participant->window->joinedAfterSequence)
            ->where('message.sequence', '<=', $conversation->lastSequence)
            ->where('message.expires_at', '>', now());
        $team = $viewer->scope->mode === TeamsMode::TeamWorkspace;
        if ($team) {
            $query->where('author.team_id', $viewer->scope->teamId)->whereIn('author.membership_id', [$viewer->id, $conversation->peer->id]);
        } else {
            $query->whereIn('author.user_id', [$viewer->id, $conversation->peer->id]);
        }
        if ($cursor !== null) {
            $query->where('message.sequence', '<', $cursor->beforeSequence);
        }
        // Fetch one extra row to establish the next bound, but never decrypt the sentinel.
        $rows = $query->orderByDesc('message.sequence')->limit($pageSize + 1)->get([
            'message.id', 'message.author_participant_id', 'message.author_epoch', 'message.sequence', 'message.version',
            'message.state', 'message.encrypted_body', 'message.body_key_version', 'message.created_at', 'message.edited_at', 'message.deleted_at', 'author.epoch as current_author_epoch',
        ]);
        $page = $rows->take($pageSize)->values();
        $next = null;
        if ($rows->count() > $pageSize) {
            $last = $page->last();
            if ($last === null) {
                throw new ChatHistoryDenied(ChatHistoryDenial::InvalidPage);
            }
            $next = new ChatHistoryCursor($conversation->id, $participant->participantId, $participant->window->epoch, ChatAdmissionSnapshot::counter($last->sequence, false));
        }
        $messages = [];
        $actions ??= ChatHistoryAuthorActions::none();
        foreach ($page->reverse() as $row) {
            $messages[] = $this->project($viewer, $conversation, $participant, $row, $actions);
        }

        return new ChatHistoryPage($messages, $next);
    }

    /** @return array<string, int|string|bool|null> */
    private function project(ChatParticipantIdentity $viewer, ChatDirectConversationRow $conversation, ChatParticipantWindowRecord $participant, #[SensitiveParameter] stdClass $row, ChatHistoryAuthorActions $actions): array
    {
        try {
            $sequence = ChatAdmissionSnapshot::counter($row->sequence, false);
            $version = ChatAdmissionSnapshot::counter($row->version, false);
            $authorEpoch = ChatAdmissionSnapshot::counter($row->author_epoch, false);
            if (! $participant->window->contains($sequence) || $sequence > $conversation->lastSequence
                || $authorEpoch > ChatAdmissionSnapshot::counter($row->current_author_epoch, false)
                || ! is_string($row->id) || ! Str::isUuid($row->id) || ! is_string($row->author_participant_id) || ! Str::isUuid($row->author_participant_id)
                || ! is_string($row->created_at) || $row->created_at === ''
                || ($row->edited_at !== null && (! is_string($row->edited_at) || $row->edited_at === ''))) {
                throw new ChatHistoryDenied(ChatHistoryDenial::InvalidRecord);
            }
            $projection = [
                'id' => (string) $row->id,
                'sequence' => $sequence,
                'version' => $version,
                'author_participant_id' => (string) $row->author_participant_id,
                'own' => (string) $row->author_participant_id === $participant->participantId,
                'created_at' => Carbon::parse($row->created_at)->utc()->toIso8601String(),
                'edited_at' => $row->edited_at === null ? null : Carbon::parse($row->edited_at)->utc()->toIso8601String(),
            ];
            if ($row->state === 'deleted' && $row->encrypted_body === null && $row->body_key_version === null && $row->deleted_at !== null) {
                return [...$projection, 'state' => 'deleted'];
            }
            if ($row->state !== 'active' || ! is_string($row->encrypted_body) || ! is_string($row->body_key_version) || $row->deleted_at !== null) {
                throw new ChatHistoryDenied(ChatHistoryDenial::InvalidRecord);
            }
            $context = ChatCipherContext::message($viewer->scope->mode, $viewer->scope->teamId, $conversation->id, (string) $row->id, (string) $row->author_participant_id, $authorEpoch, $sequence, $version);
            $body = $this->keys->decrypt($context, new ChatEncryptedValue($row->encrypted_body, $row->body_key_version));

            $createdAt = Carbon::parse($row->created_at);
            $ownCurrentEpoch = $projection['own'] && $authorEpoch === $participant->window->epoch && $version < ChatParticipantWindow::MAX_SEQUENCE && $createdAt->timestamp <= $actions->asOf;
            $withinEdit = $createdAt->timestamp <= $actions->asOf && $createdAt->copy()->addMinutes($actions->editMinutes)->timestamp > $actions->asOf;

            return [...$projection, 'state' => 'active', 'body' => $body, 'can_edit' => $ownCurrentEpoch && $actions->edit && $withinEdit, 'can_delete' => $ownCurrentEpoch && $actions->delete];
        } catch (ChatCryptoUnavailable) {
            // Fail the entire bounded page; no partial disclosure or plaintext fallback.
            throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
        } catch (ChatHistoryDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidRecord);
        }
    }
}
