<?php

namespace App\Services\Notifications;

use App\Enums\Notifications\AccountNoticeType;
use App\Jobs\SendAccountNoticePush;
use App\Models\User;
use App\Services\Announcements\AnnouncementNotificationPreferences;
use App\Services\Chat\ChatNoticeAccess;
use App\Services\Chat\ChatNotificationPreferences;
use App\Services\Notifications\Push\AnnouncementNoticeDelivery;
use App\Services\Notifications\Push\ChatNoticeDelivery;
use App\Services\Notifications\Push\ExportNoticeDelivery;
use App\Services\Notifications\Push\ForegroundNoticeDelivery;
use App\Services\Notifications\Push\PushConfiguration;
use App\Services\Settings\RuntimeSettings;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;
use Throwable;

final class AccountNoticeRecorder
{
    // Called only from successful account mutations in their existing transaction.
    public function record(User $user, AccountNoticeType $type): void
    {
        throw_if(in_array($type, [AccountNoticeType::PushTest, AccountNoticeType::ExportReady, AccountNoticeType::NewsPublished, AccountNoticeType::ChatMessage], true), LogicException::class, 'This notice requires its dedicated source.');
        $id = $this->insert($user, $type);
        // A best-effort device signal cannot block an account mutation or replace its inbox record.
        DB::afterCommit(function () use ($id): void {
            try {
                if (app(PushConfiguration::class)->credentials() !== null) {
                    SendAccountNoticePush::dispatch($id);
                }
            } catch (Throwable) {
                // No credentials, endpoints or remote responses in exception reports.
            }
        });
    }

    public function recordPushTest(User $user): string
    {
        return $this->insert($user, AccountNoticeType::PushTest);
    }

    /** Called inside the authorized generating-to-ready export transaction. */
    public function recordExportReady(User $user, string $exportId): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Export notice requires a transaction.');
        abort_unless(DB::table('operation_exports')->useWritePdo()->where('id', $exportId)
            ->where('actor_user_id', $user->getKey())->where('state', 'ready')->exists(), 409);
        if (DB::table('export_notice_sources')->useWritePdo()->where('export_id', $exportId)->exists()) {
            return;
        }
        $id = $this->insert($user, AccountNoticeType::ExportReady);
        $version = $this->enrolledVersion($user, app(NotificationPreferences::class)->exportPushVersion($user));
        DB::table('export_notice_sources')->insert([
            'notice_id' => $id, 'export_id' => $exportId, 'push_preference_version' => $version,
            'actor_access_revision' => (int) $user->access_revision, 'operations_policy_version' => app(RuntimeSettings::class)->revision('operations')['version'],
        ]);
        if ($version === null) {
            return;
        }
        $accountId = $user->getKey();
        DB::afterCommit(static function () use ($id, $accountId): void {
            try {
                $fresh = User::query()->useWritePdo()->find($accountId);
                if ($fresh && app(PushConfiguration::class)->credentials() !== null && app(ExportNoticeDelivery::class)->allowed($fresh, $id)) {
                    SendAccountNoticePush::dispatch($id);
                }
            } catch (Throwable) {
                // The durable in-app notice is independent of optional delivery.
            }
        });
    }

    /** Called in the committed publication transaction for an already authorized recipient snapshot. */
    public function recordAnnouncementPublished(User $user, string $announcementId, int $generation): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        abort_unless($generation === 1 && DB::table('announcements')->useWritePdo()->where('id', $announcementId)->where('publish_generation', $generation)->where('notify_recipients', true)->exists()
            && DB::table('announcement_recipients')->where('snapshot', true)->useWritePdo()
                ->where('announcement_id', $announcementId)->where('publish_generation', $generation)->where('user_id', $user->getKey())->exists(), 409);
        if (DB::table('announcement_notice_sources')->useWritePdo()->where('announcement_id', $announcementId)
            ->where('publish_generation', $generation)->where('user_id', $user->getKey())->exists()) {
            return;
        }
        $id = $this->insert($user, AccountNoticeType::NewsPublished);
        $version = $this->enrolledVersion($user, app(AnnouncementNotificationPreferences::class)->pushVersion($user));
        DB::table('announcement_notice_sources')->insert([
            'notice_id' => $id, 'announcement_id' => $announcementId, 'publish_generation' => $generation, 'user_id' => $user->getKey(),
            'push_preference_version' => $version, 'actor_access_revision' => (int) $user->access_revision,
            'news_policy_version' => app(RuntimeSettings::class)->revision('announcements')['version'],
        ]);
        DB::table('announcement_recipients')->where('snapshot', true)->where('announcement_id', $announcementId)->where('publish_generation', $generation)->where('user_id', $user->getKey())->update([
            'inbox_created' => true, 'push_state' => $version === null ? 'skipped' : 'pending', 'push_updated_at' => now(),
        ]);
        if ($version === null) {
            return;
        }
        $accountId = $user->getKey();
        DB::afterCommit(static function () use ($id, $accountId): void {
            $receipt = app(AnnouncementNoticeDelivery::class);
            try {
                $fresh = User::query()->useWritePdo()->find($accountId);
                if ($fresh && $receipt->allowed($fresh, $id)) {
                    SendAccountNoticePush::dispatch($id)->delay(ForegroundNoticeDelivery::GRACE_SECONDS);
                    $receipt->queued($id);
                } else {
                    $receipt->suppress($id);
                }
            } catch (Throwable) {
                // An ambiguous queue result cannot become an invented provider outcome.
                $receipt->queueUnknown($id);
            }
        });
    }

    /** Called inside a new, authorized direct message transaction, never on replay or mutation. */
    public function recordChatMessage(User $peer, ChatParticipantIdentity $author, string $conversation, string $message, int $authorEpoch, int $peerEpoch): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        if (DB::table('chat_conversation_notice_sources')->useWritePdo()->where('message_id', $message)->exists()) {
            return;
        }
        $id = $this->insert($peer, AccountNoticeType::ChatMessage);
        $version = $this->enrolledVersion($peer, app(ChatNotificationPreferences::class)->pushVersion($peer));
        DB::table('chat_conversation_notice_sources')->insert([
            'notice_id' => $id, 'user_id' => $peer->getKey(), 'conversation_id' => $conversation,
            'message_id' => $message, 'team_id' => $author->scope->teamId, 'author_identity' => $author->id,
            'author_epoch' => $authorEpoch, 'peer_epoch' => $peerEpoch, 'push_preference_version' => $version,
        ]);
        throw_unless(app(ChatNoticeAccess::class)->destination($peer, $id) !== null, LogicException::class, 'Chat notice unavailable.');
        if ($version === null) {
            return;
        }
        $this->queueChatPushAfterCommit($peer, $id);
    }

    /** Called only for current, exact space recipients under the shared mutation lock. */
    public function recordChatSpaceMessage(User $peer, ChatParticipantIdentity $author, string $space, string $message, int $authorEpoch, string $recipient, int $recipientEpoch): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        if ($author->scope->teamId === null || DB::table('chat_space_notice_sources')->useWritePdo()->where('message_id', $message)->where('recipient_participant_id', $recipient)->exists()) {
            return;
        }
        $id = $this->insert($peer, AccountNoticeType::ChatMessage);
        $version = $this->enrolledVersion($peer, app(ChatNotificationPreferences::class)->pushVersion($peer));
        DB::table('chat_space_notice_sources')->insert([
            'notice_id' => $id, 'user_id' => $peer->getKey(), 'team_id' => $author->scope->teamId,
            'space_id' => $space, 'message_id' => $message, 'author_identity' => $author->id,
            'author_epoch' => $authorEpoch, 'recipient_participant_id' => $recipient, 'recipient_epoch' => $recipientEpoch,
            'push_preference_version' => $version,
        ]);
        if ($version === null) {
            return;
        }
        $this->queueChatPushAfterCommit($peer, $id);
    }

    private function enrolledVersion(User $user, ?int $version): ?int
    {
        return $version !== null && app(PushSubscriptions::class)->hasEligibleDevice($user) ? $version : null;
    }

    private function queueChatPushAfterCommit(User $peer, string $id): void
    {
        $accountId = $peer->getKey();
        DB::afterCommit(static function () use ($id, $accountId): void {
            try {
                $fresh = User::query()->useWritePdo()->find($accountId);
                if ($fresh && app(ChatNoticeDelivery::class)->allowed($fresh, $id)) {
                    SendAccountNoticePush::dispatch($id)->delay(ForegroundNoticeDelivery::GRACE_SECONDS);
                }
            } catch (Throwable) {
                // Optional delivery is independent of the durable notice.
            }
        });
    }

    private function insert(User $user, AccountNoticeType $type): string
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Account notice requires a transaction.');
        $id = (string) Str::uuid7();
        DB::table('account_notices')->insert([
            'id' => $id,
            'user_id' => $user->getKey(),
            'type' => $type->value,
            'created_at' => now(),
            'read_at' => null,
        ]);

        return $id;
    }
}
