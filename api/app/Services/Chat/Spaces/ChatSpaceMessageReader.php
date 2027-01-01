<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatHistoryDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use App\Support\Chat\Messaging\ChatHistoryCursor;
use App\Support\Chat\Messaging\ChatHistoryPage;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Bounded same-space history strictly after current joined watermark. */
final class ChatSpaceMessageReader
{
    public const MAX_PAGE_SIZE = 25;

    public function __construct(private readonly ChatSpaceMessageAccess $access, private readonly ChatSpaceAuthority $authority, private readonly RuntimeSettings $runtime, private readonly ChatKeySource $keys) {}

    public function read(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $id, int $epoch, ?ChatHistoryCursor $cursor, int $limit): ChatHistoryPage
    {
        if ($limit < 1 || $limit > self::MAX_PAGE_SIZE) {
            throw new ChatHistoryDenied(ChatHistoryDenial::InvalidPage);
        }
        try {
            return DB::transaction(function () use ($request, $scope, $kind, $id, $epoch, $cursor, $limit): ChatHistoryPage {
                AccessMutationLock::acquire();
                [$actor, $space, $viewer] = $this->access->locked($request, $scope, $kind, $id, $epoch, ChatSpaceCapability::View);
                $high = ChatAdmissionSnapshot::counter($space->last_sequence, true);
                if ($cursor !== null && ($cursor->conversationId !== $id || $cursor->participantId !== $viewer->participantId || $cursor->epoch !== $epoch || $cursor->beforeSequence <= $viewer->window->joinedAfterSequence || $cursor->beforeSequence > $high)) {
                    throw new ChatHistoryDenied(ChatHistoryDenial::InvalidCursor);
                }
                $canSend = false;
                try {
                    $canSend = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::Send)->id === $actor->id;
                } catch (ChatAdmissionDenied) {
                    // View-only members may read but never edit/delete/send.
                }
                $policy = $this->runtime->read(ChatSettings::class);
                $ring = $this->keys->ring() ?? throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
                $now = now();
                $query = DB::table('chat_space_messages as message')->useWritePdo()->join('chat_space_participants as author', function (JoinClause $join): void {
                    $join->on('author.id', '=', 'message.author_participant_id')->on('author.space_id', '=', 'message.space_id');
                })->leftJoin('team_memberships as membership', function (JoinClause $join): void {
                    $join->on('membership.id', '=', 'author.membership_id')->on('membership.team_id', '=', 'author.team_id')->where('membership.active', true);
                })->leftJoin('users as account', function (JoinClause $join): void {
                    $join->on('account.id', '=', 'membership.user_id')->whereNull('account.deactivated_at')->whereNotNull('account.email_verified_at');
                })->where('message.space_id', $id)->where('author.team_id', $scope->teamId)->where('message.sequence', '>', $viewer->window->joinedAfterSequence)->where('message.sequence', '<=', $high)->where('message.expires_at', '>', $now);
                if ($cursor !== null) {
                    $query->where('message.sequence', '<', $cursor->beforeSequence);
                }
                $rows = $query->orderByDesc('message.sequence')->limit($limit + 1)->get(['message.*', 'author.epoch as current_author_epoch', 'account.name as author_label']);
                $page = $rows->take($limit)->values();
                $next = $rows->count() > $limit ? new ChatHistoryCursor($id, $viewer->participantId, $epoch, ChatAdmissionSnapshot::counter($page->last()->sequence, false)) : null;
                $messages = [];
                foreach ($page->reverse() as $row) {
                    $sequence = ChatAdmissionSnapshot::counter($row->sequence, false);
                    $version = ChatAdmissionSnapshot::counter($row->version, false);
                    $authorEpoch = ChatAdmissionSnapshot::counter($row->author_epoch, false);
                    if (! $viewer->window->contains($sequence) || $sequence > $high || $authorEpoch > ChatAdmissionSnapshot::counter($row->current_author_epoch, false) || ! Str::isUuid($row->id) || ! Str::isUuid($row->author_participant_id)) {
                        throw new ChatHistoryDenied(ChatHistoryDenial::InvalidRecord);
                    }
                    $own = $row->author_participant_id === $viewer->participantId;
                    $label = is_string($row->author_label) ? trim(preg_replace('/[\p{Cc}]/u', '', $row->author_label) ?? '') : '';
                    $created = Carbon::parse($row->created_at);
                    $projection = ['id' => $row->id, 'sequence' => $sequence, 'version' => $version, 'author_participant_id' => $row->author_participant_id, 'author_label' => $label === '' ? null : mb_substr($label, 0, 120), 'own' => $own, 'created_at' => $created->copy()->utc()->toIso8601String(), 'edited_at' => $row->edited_at === null ? null : Carbon::parse($row->edited_at)->utc()->toIso8601String()];
                    if ($row->state === 'deleted' && $row->encrypted_body === null && $row->body_key_version === null && $row->deleted_at !== null) {
                        $messages[] = [...$projection, 'state' => 'deleted'];

                        continue;
                    }
                    if ($row->state !== 'active' || ! is_string($row->encrypted_body) || ! is_string($row->body_key_version) || $row->deleted_at !== null) {
                        throw new ChatHistoryDenied(ChatHistoryDenial::InvalidRecord);
                    }
                    $context = ChatCipherContext::spaceMessage($scope->mode, $scope->teamId, $kind, $id, $row->id, $row->author_participant_id, $authorEpoch, $sequence, $version);
                    $body = $ring->decrypt($context, new ChatEncryptedValue($row->encrypted_body, $row->body_key_version));
                    $ownCurrent = $canSend && $own && $authorEpoch === $epoch && $version < ChatParticipantWindow::MAX_SEQUENCE && $created->lessThanOrEqualTo($now);
                    $messages[] = [...$projection, 'state' => 'active', 'body' => $body, 'can_edit' => $ownCurrent && $created->copy()->addMinutes($policy->edit_window_minutes)->greaterThan($now), 'can_delete' => $ownCurrent && $policy->author_delete_enabled];
                }

                return new ChatHistoryPage($messages, $next);
            });
        } catch (ChatAdmissionDenied|ChatHistoryDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
        }
    }
}
