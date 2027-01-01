<?php

namespace App\Queries\Notifications;

use App\Enums\Notifications\AccountNoticeType;
use App\Models\AccountNotice;
use App\Models\User;
use App\Services\Announcements\AnnouncementNoticeAccess;
use App\Services\Operations\OperationsExports;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

final class AccountNoticeQuery
{
    public const PAGE_SIZE = 20;

    /** @return array{items: list<array{id: string,type:string,created_at:string,read_at:?string,download_available?:bool,download_expires_at?:string}>, unread_count:int,next_cursor:?string} */
    public function page(User $user, string $filter, ?string $cursor): array
    {
        $query = $this->bellModel($user);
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
            $downloads = app(OperationsExports::class)->noticeDownloadPresentations($user, $exportNoticeIds);
            // Expiry is owned notice lifecycle metadata, not source authorization or a scope identifier.
            // The source link disappears when the encrypted artifact is pruned; never guess its old expiry.
            if ($exportNoticeIds !== []) {
                foreach (DB::table('export_notice_sources as source')->useWritePdo()
                    ->join('operation_exports as export', 'export.id', '=', 'source.export_id')
                    ->whereIn('source.notice_id', $exportNoticeIds)
                    ->where('export.actor_user_id', $user->getKey())->pluck('export.expires_at', 'source.notice_id') as $id => $expiry) {
                    $expiries[(string) $id] = Carbon::parse($expiry, 'UTC')->utc()->toISOString();
                }
            }
        } catch (Throwable) {
            // The private inbox remains usable if optional export lookup is unavailable.
        }
        $announcementNoticeIds = $page->filter(fn ($row) => $row->type === AccountNoticeType::NewsPublished->value)->map(fn ($row) => (string) $row->id)->values()->all();
        $announcementPresentations = app(AnnouncementNoticeAccess::class)->inboxPresentations($user, $announcementNoticeIds);
        $items = [];
        foreach ($page as $row) {
            $announcementDestination = $announcementPresentations[(string) $row->id] ?? null;
            $expiry = $expiries[(string) $row->id] ?? null;
            $downloadAvailable = $expiry !== null && Carbon::parse($expiry)->isFuture() && isset($downloads[(string) $row->id]);
            $items[] = [
                'id' => (string) $row->id,
                'type' => (string) $row->type,
                'created_at' => Carbon::parse($row->created_at)->utc()->toISOString(),
                'read_at' => $row->read_at === null ? null : Carbon::parse($row->read_at)->utc()->toISOString(),
                ...($row->type === AccountNoticeType::ExportReady->value ? [
                    'download_available' => $downloadAvailable,
                    ...($expiry !== null ? ['download_expires_at' => $expiry] : []),
                    ...($downloadAvailable ? $downloads[(string) $row->id] : []),
                ] : []),
                ...($row->type === AccountNoticeType::NewsPublished->value ? ['news_available' => $announcementDestination !== null, ...($announcementDestination ?? [])] : []),
            ];
        }

        return [
            'items' => $items,
            'unread_count' => $this->bell($user)->whereNull('read_at')->count(),
            'next_cursor' => $hasNext ? $items[count($items) - 1]['id'] : null,
        ];
    }

    /** Chat unread belongs to its own read marker; preserve notice sources for push. */
    public function bell(User $user): Builder
    {
        return $this->bellModel($user)->toBase();
    }

    /** @return EloquentBuilder<AccountNotice> */
    private function bellModel(User $user): EloquentBuilder
    {
        return $user->accountNotices()->getQuery()->visibleInBell()->useWritePdo();
    }
}
