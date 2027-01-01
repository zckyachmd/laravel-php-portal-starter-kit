<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Services\Notifications\AccountNoticeRecorder;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Support\Facades\DB;
use stdClass;

final class ChatSpaceNotices
{
    public function __construct(private readonly ChatSpaceNoticeAccess $access, private readonly ChatSpaceDeliveryAuthority $authority, private readonly AccountNoticeRecorder $inbox) {}

    /** Only a new committed message can create notices; recipients must already have current exact admission. */
    public function recordLocked(ChatParticipantIdentity $author, ChatSpaceKind $kind, stdClass $space, string $message, int $epoch, int $sequence): void
    {
        if (! $this->access->allowedByPolicy() || $author->scope->teamId === null) {
            return;
        }
        $rows = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $space->id)->where('team_id', $author->scope->teamId)
            ->where('membership_id', '<>', $author->id)->whereNull('left_at')->where('joined_after_sequence', '<', $sequence)
            ->orderBy('id')->limit(200)->get(['id', 'epoch']);
        // The locked space row precedes the committed sequence increment.
        $space = clone $space;
        $space->last_sequence = $sequence;
        foreach ($rows as $row) {
            $recipient = $this->authority->recipientLocked($author->scope, $kind, $space, (string) $row->id, (int) $row->epoch, $sequence, $author->id);
            if ($recipient !== null) {
                $this->inbox->recordChatSpaceMessage($recipient[0], $author, (string) $space->id, $message, $epoch, (string) $row->id, (int) $row->epoch);
            }
        }
    }
}
