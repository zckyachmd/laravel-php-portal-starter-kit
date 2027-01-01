<?php

namespace App\Services\Notifications\Push;

use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Announcements\AnnouncementNoticeAccess;
use App\Services\Announcements\AnnouncementNotificationPreferences;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

final class AnnouncementNoticeDelivery
{
    public function __construct(private readonly AnnouncementNoticeAccess $access, private readonly AnnouncementNotificationPreferences $preferences) {}

    public function allowed(User $user, string $noticeId): bool
    {
        try {
            $source = DB::table('announcement_notice_sources as source')->useWritePdo()->join('account_notices as notice', 'notice.id', '=', 'source.notice_id')
                ->where('source.notice_id', $noticeId)->where('source.user_id', $user->getKey())->where('notice.user_id', $user->getKey())
                ->where('notice.type', AccountNoticeType::NewsPublished->value)->whereNull('notice.read_at')
                ->where('notice.created_at', '>=', now()->subMinutes(5))->first(['source.push_preference_version', 'source.actor_access_revision', 'source.news_policy_version']);

            return $source !== null && $source->push_preference_version !== null
                && (int) $source->push_preference_version === $this->preferences->pushVersion($user)
                && (int) $source->actor_access_revision === (int) $user->access_revision
                && (int) $source->news_policy_version === app(RuntimeSettings::class)->revision('announcements')['version']
                && $this->access->destination($user, $noticeId) !== null;
        } catch (Throwable) {
            return false;
        }
    }

    /** Receipt transitions never store endpoint, device, message or external provider payload. */
    private function transition(string $noticeId, array $from, string $state): bool
    {
        try {
            $source = DB::table('announcement_notice_sources')->useWritePdo()->where('notice_id', $noticeId)->first(['announcement_id', 'publish_generation', 'user_id']);

            return $source !== null && DB::table('announcement_recipients')->where('snapshot', true)->where('announcement_id', $source->announcement_id)
                ->where('publish_generation', $source->publish_generation)->where('user_id', $source->user_id)->whereIn('push_state', $from)
                ->update(['push_state' => $state, 'push_updated_at' => now()]) === 1;
        } catch (Throwable) {
            return false;
        }
    }

    public function queued(string $id): void
    {
        $this->transition($id, ['pending'], 'queued');
    }

    public function queueUnknown(string $id): void
    {
        $this->transition($id, ['pending'], 'unknown');
    }

    public function suppress(string $id): void
    {
        $this->transition($id, ['pending', 'queued'], 'skipped');
    }

    public function begin(string $id): bool
    {
        return $this->transition($id, ['pending', 'queued'], 'processing');
    }

    public function finish(string $id, bool $accepted, bool $uncertain, bool $attempted): void
    {
        $this->transition($id, ['processing'], $accepted ? 'accepted' : ($uncertain ? 'unknown' : ($attempted ? 'failed' : 'skipped')));
    }

    public function claim(User $user, string $noticeId, string $endpointHash): bool
    {
        try {
            return $this->allowed($user, $noticeId)
                && Cache::store('database')->add('portal:news-notice:'.$noticeId.':'.$endpointHash, true, 600);
        } catch (Throwable) {
            return false;
        }
    }
}
