<?php

namespace App\Inbox\Push;

use App\Inbox\AccountNoticeType;
use App\Inbox\NotificationPreferences;
use App\Models\User;
use App\Services\Operations\OperationsExports;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ExportNoticeDelivery
{
    public function __construct(private readonly NotificationPreferences $preferences, private readonly OperationsExports $exports) {}

    public function allowed(User $user, string $noticeId): bool
    {
        try {
            $source = DB::table('account_notice_export_sources as source')->useWritePdo()
                ->join('account_notices as notice', 'notice.id', '=', 'source.notice_id')
                ->where('source.notice_id', $noticeId)->where('notice.user_id', $user->getKey())
                ->where('notice.type', AccountNoticeType::ExportReady->value)->whereNull('notice.read_at')
                ->where('notice.created_at', '>=', now()->subMinutes(5))
                ->first(['source.export_id', 'source.push_preference_version', 'source.actor_access_revision', 'source.operations_policy_version']);
            if ($source === null || $source->push_preference_version === null || $this->preferences->exportPushVersion($user) !== (int) $source->push_preference_version
                || (int) $source->actor_access_revision !== (int) $user->access_revision
                || (int) $source->operations_policy_version !== app(RuntimeSettings::class)->revision('operations')['version']) {
                return false;
            }

            return $this->exports->canNotifyReady($user, (string) $source->export_id);
        } catch (Throwable) {
            return false;
        }
    }

    public function claim(User $user, string $noticeId, string $endpointHash): bool
    {
        try {
            return $this->allowed($user, $noticeId)
                && Cache::store('database')->add('portal:export-notice:'.$noticeId.':'.$endpointHash, true, 600)
                && $this->allowed($user, $noticeId);
        } catch (Throwable) {
            // The cache claim outlives the five-minute notice window. No retry after an ambiguous send.
            return false;
        }
    }
}
