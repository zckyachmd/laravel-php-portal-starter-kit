<?php

namespace App\Inbox;

use App\Inbox\Push\ExportNoticeDelivery;
use App\Inbox\Push\NewsNoticeDelivery;
use App\Inbox\Push\PushConfiguration;
use App\Inbox\Push\PushSubscriptions;
use App\Jobs\SendAccountNoticePush;
use App\Models\User;
use App\News\NewsNoticeAccess;
use App\News\NewsNotificationPreferences;
use App\Services\Operations\OperationsExports;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;
use Throwable;

final class AccountInbox
{
    public const PAGE_SIZE = 20;

    // Called only from successful account mutations in their existing transaction.
    public function record(User $user, AccountNoticeType $type): void
    {
        throw_if(in_array($type, [AccountNoticeType::PushTest, AccountNoticeType::ExportReady, AccountNoticeType::NewsPublished], true), LogicException::class, 'This notice requires its dedicated source.');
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
        abort_unless(DB::table('portal_operations_exports')->useWritePdo()->where('id', $exportId)
            ->where('actor_user_id', $user->getKey())->where('state', 'ready')->exists(), 409);
        if (DB::table('account_notice_export_sources')->useWritePdo()->where('export_id', $exportId)->exists()) {
            return;
        }
        $id = $this->insert($user, AccountNoticeType::ExportReady);
        $version = app(NotificationPreferences::class)->exportPushVersion($user);
        if ($version !== null && ! app(PushSubscriptions::class)->hasEligibleDevice($user)) {
            $version = null;
        }
        DB::table('account_notice_export_sources')->insert([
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
    public function recordNewsPublished(User $user, string $announcementId, int $generation): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        abort_unless($generation === 1 && DB::table('portal_announcement_recipients')->useWritePdo()
            ->where('announcement_id', $announcementId)->where('publish_generation', $generation)->where('user_id', $user->getKey())->exists(), 409);
        if (DB::table('portal_news_notice_sources')->useWritePdo()->where('announcement_id', $announcementId)
            ->where('publish_generation', $generation)->where('user_id', $user->getKey())->exists()) {
            return;
        }
        $id = $this->insert($user, AccountNoticeType::NewsPublished);
        $version = app(NewsNotificationPreferences::class)->pushVersion($user);
        if ($version !== null && ! app(PushSubscriptions::class)->hasEligibleDevice($user)) {
            $version = null;
        }
        DB::table('portal_news_notice_sources')->insert([
            'notice_id' => $id, 'announcement_id' => $announcementId, 'publish_generation' => $generation, 'user_id' => $user->getKey(),
            'push_preference_version' => $version, 'actor_access_revision' => (int) $user->access_revision,
            'news_policy_version' => app(RuntimeSettings::class)->revision('announcements')['version'],
        ]);
        DB::table('portal_announcement_recipients')->where('announcement_id', $announcementId)->where('publish_generation', $generation)->where('user_id', $user->getKey())->update([
            'inbox_created' => true, 'push_state' => $version === null ? 'skipped' : 'pending', 'push_updated_at' => now(),
        ]);
        if ($version === null) {
            return;
        }
        $accountId = $user->getKey();
        DB::afterCommit(static function () use ($id, $accountId): void {
            $receipt = app(NewsNoticeDelivery::class);
            try {
                $fresh = User::query()->useWritePdo()->find($accountId);
                if ($fresh && $receipt->allowed($fresh, $id)) {
                    SendAccountNoticePush::dispatch($id);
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

    /** @return array{items: list<array{id: string,type:string,created_at:string,read_at:?string,download_available?:bool,download_expires_at?:string}>, unread_count:int,next_cursor:?string} */
    public function page(User $user, string $filter, ?string $cursor): array
    {
        $query = $this->owned($user);
        if ($filter === 'unread') {
            $query->whereNull('read_at');
        }
        if ($cursor !== null) {
            $query->where('id', '<', $cursor);
        }

        $rows = $query->orderByDesc('id')->limit(self::PAGE_SIZE + 1)->get(['id', 'type', 'created_at', 'read_at']);
        $hasNext = $rows->count() > self::PAGE_SIZE;
        $page = $rows->take(self::PAGE_SIZE);
        $exportNoticeIds = $page->filter(fn ($row) => $row->type === AccountNoticeType::ExportReady->value)->map(fn ($row) => (string) $row->id)->values()->all();
        $downloads = [];
        $expiries = [];
        try {
            $downloads = app(OperationsExports::class)->noticeDownloadAvailability($user, $exportNoticeIds);
            // Expiry is owned notice lifecycle metadata, not source authorization or a scope identifier.
            // The source link disappears when the encrypted artifact is pruned; never guess its old expiry.
            if ($exportNoticeIds !== []) {
                foreach (DB::table('account_notice_export_sources as source')->useWritePdo()
                    ->join('portal_operations_exports as export', 'export.id', '=', 'source.export_id')
                    ->whereIn('source.notice_id', $exportNoticeIds)
                    ->where('export.actor_user_id', $user->getKey())->pluck('export.expires_at', 'source.notice_id') as $id => $expiry) {
                    $expiries[(string) $id] = Carbon::parse($expiry, 'UTC')->utc()->toISOString();
                }
            }
        } catch (Throwable) {
            // The private inbox remains usable if optional export lookup is unavailable.
        }
        $items = [];
        foreach ($page as $row) {
            $newsDestination = $row->type === AccountNoticeType::NewsPublished->value ? app(NewsNoticeAccess::class)->destination($user, (string) $row->id) : null;
            $items[] = [
                'id' => (string) $row->id,
                'type' => (string) $row->type,
                'created_at' => Carbon::parse($row->created_at)->utc()->toISOString(),
                'read_at' => $row->read_at === null ? null : Carbon::parse($row->read_at)->utc()->toISOString(),
                ...($row->type === AccountNoticeType::ExportReady->value ? [
                    'download_available' => isset($expiries[(string) $row->id]) && Carbon::parse($expiries[(string) $row->id])->isFuture() && ($downloads[(string) $row->id] ?? false),
                    ...(isset($expiries[(string) $row->id]) ? ['download_expires_at' => $expiries[(string) $row->id]] : []),
                ] : []),
                ...($row->type === AccountNoticeType::NewsPublished->value ? ['news_available' => $newsDestination !== null, ...($newsDestination ?? [])] : []),
            ];
        }

        return [
            'items' => $items,
            'unread_count' => $this->owned($user)->whereNull('read_at')->count(),
            'next_cursor' => $hasNext ? $items[count($items) - 1]['id'] : null,
        ];
    }

    public function markRead(User $user, string $id): void
    {
        $query = $this->owned($user)->where('id', $id);
        abort_unless((clone $query)->exists(), 404);
        $query->whereNull('read_at')->update(['read_at' => now()]);
    }

    public function markAllRead(User $user): void
    {
        $this->owned($user)->whereNull('read_at')->update(['read_at' => now()]);
    }

    private function owned(User $user): Builder
    {
        return DB::table('account_notices')->useWritePdo()->where('user_id', $user->getKey())
            ->whereIn('type', array_column(AccountNoticeType::cases(), 'value'));
    }
}
