<?php

namespace App\Services\Chat;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Admission\ChatScopedPermissions;
use App\Services\Chat\Direct\ChatDirectRecipientAuthority;
use App\Services\Chat\Spaces\ChatSpaceNoticeAccess;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ChatNoticeAccess
{
    public function __construct(private readonly InstallationProfile $profile, private readonly AddonPolicy $policy, private readonly RuntimeSettings $settings, private readonly ChatScopedPermissions $permissions, private readonly ChatDirectConversationQuery $conversations, private readonly ChatParticipantWindows $windows, private readonly ChatDirectRecipientAuthority $recipients) {}

    private function enabled(): bool
    {
        $this->policy->requireEnabled(AddonKey::Chat);
        $settings = $this->settings->read(ChatSettings::class);

        return $settings->enabled && $settings->dm_enabled && $settings->recipient_policy === 'all_eligible';
    }

    public function categoryAvailable(User $user): bool
    {
        try {
            if (! $this->enabled() || ! $user->isActive() || ! $user->hasVerifiedEmail()) {
                return false;
            }
            if ($this->profile->verifyMarker() === TeamsMode::SingleWorkspace) {
                return $this->permissions->application($user, ['chat.view']);
            }
            foreach (TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')->where('membership.user_id', $user->getKey())->where('team.active', true)->select('membership.team_id')->cursor() as $team) {
                if ($this->permissions->membership($user, (string) $team->team_id, ['team.chat.view']) !== null) {
                    return true;
                }
            }
        } catch (Throwable) {
            // An optional adapter must not break account preferences.
        }

        return false;
    }

    /** @return array{chat_conversation_id:string,chat_team_id:?string}|array{chat_space_id:string,chat_space_kind:string,chat_team_id:string}|null */
    public function destination(User $user, string $noticeId, bool $push = false, bool $unread = false): ?array
    {
        try {
            if ($this->profile->verifyMarker() === TeamsMode::TeamWorkspace && DB::table('chat_space_notice_sources')->useWritePdo()->where('notice_id', $noticeId)->where('user_id', $user->getKey())->exists()) {
                return app(ChatSpaceNoticeAccess::class)->destination($user, $noticeId, $push, $unread);
            }

            return DB::transaction(function () use ($user, $noticeId, $push, $unread): ?array {
                AccessMutationLock::acquire();
                if (! $this->enabled()) {
                    return null;
                }
                $source = DB::table('chat_conversation_notice_sources as source')->useWritePdo()->join('account_notices as notice', 'notice.id', '=', 'source.notice_id')
                    ->where('source.notice_id', $noticeId)->where('source.user_id', $user->getKey())->where('notice.user_id', $user->getKey())->where('notice.type', AccountNoticeType::ChatMessage->value);
                if ($push) {
                    $source->whereNull('notice.read_at')->where('notice.created_at', '>=', now()->subMinutes(5));
                }
                $row = $source->first(['source.*']);
                if ($row === null) {
                    return null;
                }
                $mode = $this->profile->verifyMarker();
                $scope = ChatScope::forMode($mode, $row->team_id);
                $author = new ChatParticipantIdentity($scope, (string) $row->author_identity);
                $conversation = $this->conversations->lock($author, (string) $row->conversation_id);
                $this->recipients->requireEligibleAccountLocked($author, send: true);
                $peer = $this->recipients->requireEligibleAccountLocked($conversation->peer);
                if ((string) $peer->getKey() !== (string) $user->getKey()) {
                    return null;
                }
                $authorWindow = $this->windows->currentDirectLocked($author, $conversation->id, (int) $row->author_epoch);
                $peerWindow = $this->windows->currentDirectLocked($conversation->peer, $conversation->id, (int) $row->peer_epoch);
                $message = DB::table('chat_conversation_messages')->useWritePdo()->where('conversation_id', $conversation->id)->where('id', $row->message_id)
                    ->where('author_participant_id', $authorWindow->participantId)->where('author_epoch', $row->author_epoch)->where('state', 'active')->where('expires_at', '>', now())->first(['sequence', 'version']);
                if ($message === null || (($push || $unread) && (int) $message->version !== 1)) {
                    return null;
                }
                $sequence = ChatAdmissionSnapshot::counter($message->sequence, false);
                if ($sequence > $conversation->lastSequence || ! $authorWindow->window->contains($sequence) || ! $peerWindow->window->contains($sequence) || (($push || $unread) && $sequence <= $peerWindow->window->lastReadSequence)) {
                    return null;
                }
                if ($push && ($row->push_preference_version === null || (int) $row->push_preference_version !== app(ChatNotificationPreferences::class)->pushVersion($peer))) {
                    return null;
                }

                return ['chat_conversation_id' => $conversation->id, 'chat_team_id' => $scope->teamId];
            });
        } catch (Throwable) {
            return null;
        }
    }
}
