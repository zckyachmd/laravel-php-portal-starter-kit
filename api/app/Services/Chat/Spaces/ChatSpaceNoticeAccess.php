<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\ChatNotificationPreferences;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\ChatScope;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ChatSpaceNoticeAccess
{
    public function __construct(private readonly ChatSpaceDeliveryAuthority $authority, private readonly RuntimeSettings $settings) {}

    public function allowedByPolicy(): bool
    {
        return $this->settings->read(ChatSettings::class)->notification_category === 'all_messages';
    }

    /** @return array{chat_space_id:string,chat_space_kind:string,chat_team_id:string}|null */
    public function destination(User $user, string $noticeId, bool $push, bool $unread = false): ?array
    {
        try {
            return DB::transaction(function () use ($user, $noticeId, $push, $unread): ?array {
                AccessMutationLock::acquire();
                if (! $this->allowedByPolicy()) {
                    return null;
                }
                $query = DB::table('chat_space_notice_sources as source')->useWritePdo()->join('account_notices as notice', 'notice.id', '=', 'source.notice_id')
                    ->join('chat_spaces as space', function ($join): void {
                        $join->on('space.id', '=', 'source.space_id')->on('space.team_id', '=', 'source.team_id');
                    })->join('chat_space_messages as message', function ($join): void {
                        $join->on('message.id', '=', 'source.message_id')->on('message.space_id', '=', 'source.space_id');
                    })->where('source.notice_id', $noticeId)->where('source.user_id', $user->getKey())->where('notice.user_id', $user->getKey())
                    ->where('notice.type', AccountNoticeType::ChatMessage->value)->where('message.state', 'active');
                if ($push || $unread) {
                    $query->whereNull('notice.read_at')->where('notice.created_at', '>=', now()->subMinutes(5))->where('message.version', 1);
                }
                $row = $query->first(['source.*', 'space.kind', 'message.version']);
                if ($row === null) {
                    return null;
                }
                $scope = ChatScope::forMode(TeamsMode::TeamWorkspace, (string) $row->team_id);
                $kind = ChatSpaceKind::from((string) $row->kind);
                [$space, $sequence] = $this->authority->messageLocked($scope, $kind, (string) $row->space_id, (string) $row->message_id, (string) $row->author_identity, (int) $row->author_epoch, (int) $row->version, 'active');
                $recipient = $this->authority->recipientLocked($scope, $kind, $space, (string) $row->recipient_participant_id, (int) $row->recipient_epoch, $sequence, (string) $row->author_identity);
                if ($recipient === null || (string) $recipient[0]->getKey() !== (string) $user->getKey()) {
                    return null;
                }
                if ((($push || $unread) && $sequence <= $recipient[1]->lastReadSequence) || ($push && ($row->push_preference_version === null || (int) $row->push_preference_version !== app(ChatNotificationPreferences::class)->pushVersion($recipient[0])))) {
                    return null;
                }

                return ['chat_space_id' => (string) $space->id, 'chat_space_kind' => $kind->value, 'chat_team_id' => (string) $row->team_id];
            });
        } catch (Throwable) {
            return null;
        }
    }
}
