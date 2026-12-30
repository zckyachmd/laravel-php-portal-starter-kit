<?php

namespace App\Inbox\Push;

use App\Inbox\AccountNoticeType;
use App\Models\User;
use App\News\NewsNoticeAccess;
use App\News\NewsNotificationPreferences;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

final class NewsNoticeDelivery
{
    public function __construct(private readonly NewsNoticeAccess $access, private readonly NewsNotificationPreferences $preferences) {}

    public function allowed(User $user, string $noticeId): bool
    {
        try {
            $source = DB::table('portal_news_notice_sources as source')->useWritePdo()->join('account_notices as notice', 'notice.id', '=', 'source.notice_id')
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
