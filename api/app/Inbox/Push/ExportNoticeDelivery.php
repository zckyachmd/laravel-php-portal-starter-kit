<?php

namespace App\Inbox\Push;

use App\Inbox\NotificationPreferences;
use App\Models\User;
use App\Services\Operations\OperationsExports;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ExportNoticeDelivery
{
    public function __construct(private readonly NotificationPreferences $preferences, private readonly OperationsExports $exports) {}

    public function allowed(User $user, string $noticeId): bool
    {
        try {
            $source = DB::table('account_notice_export_sources')->useWritePdo()->where('notice_id', $noticeId)->first(['export_id', 'push_preference_version']);
            if ($source === null || $source->push_preference_version === null || $this->preferences->exportPushVersion($user) !== (int) $source->push_preference_version) {
                return false;
            }

            return $this->exports->canNotifyReady($user, (string) $source->export_id);
        } catch (Throwable) {
            return false;
        }
    }

    public function claim(User $user, string $noticeId, string $registrationId): bool
    {
        try {
            return $this->allowed($user, $noticeId)
                && Cache::store('database')->add('portal:export-notice:'.$noticeId.':'.$registrationId, true, 600)
                && $this->allowed($user, $noticeId);
        } catch (Throwable) {
            // The cache claim outlives the five-minute notice window. No retry after an ambiguous send.
            return false;
        }
    }
}
