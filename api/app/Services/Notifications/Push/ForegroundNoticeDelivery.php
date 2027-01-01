<?php

namespace App\Services\Notifications\Push;

use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Announcements\AnnouncementNoticeAccess;
use App\Services\Chat\ChatNoticeAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ForegroundNoticeDelivery
{
    public const GRACE_SECONDS = 5;

    private const RECENT_SECONDS = 15;

    private const CLAIM_SECONDS = 600;

    private const MAX_ITEMS = 20;

    public static function supports(string $type): bool
    {
        return in_array($type, [AccountNoticeType::ChatMessage->value, AccountNoticeType::NewsPublished->value], true);
    }

    public static function sessionBinding(User $user, string $session): string
    {
        return hash_hmac('sha256', 'web-push|'.$user->getKey().'|'.$session, (string) config('app.key'));
    }

    /** The exact session registration may have one winning channel per notice. */
    public function claimNative(string $noticeId, string $sessionBinding): bool
    {
        return $this->claim($noticeId, $sessionBinding, 'native');
    }

    private function claim(string $noticeId, string $sessionBinding, string $channel): bool
    {
        try {
            return Cache::store('database')->add('portal:foreground-notice:'.$noticeId.':'.$sessionBinding, $channel, self::CLAIM_SECONDS);
        } catch (Throwable) {
            return false;
        }
    }

    /** @return list<array<string,mixed>> */
    public function recent(User $user): array
    {
        $items = [];
        foreach ($this->query($user)->orderByDesc('id')->limit(self::MAX_ITEMS)->get(['id', 'type', 'created_at']) as $row) {
            $item = $this->presentation($user, $row);
            if ($item !== null) {
                $items[] = $item;
            }
        }

        return $items;
    }

    /** The client requests only a newly observed focused event, never a historical replay. */
    public function claimForeground(User $user, string $session, string $noticeId): ?array
    {
        $row = $this->query($user)->where('id', $noticeId)->first(['id', 'type', 'created_at']);
        $item = $row === null ? null : $this->presentation($user, $row);
        if ($item === null || ! $this->claim($noticeId, self::sessionBinding($user, $session), 'foreground')) {
            return null;
        }

        return $item;
    }

    private function query(User $user): Builder
    {
        return DB::table('account_notices')->useWritePdo()->where('user_id', $user->getKey())
            ->whereIn('type', [AccountNoticeType::ChatMessage->value, AccountNoticeType::NewsPublished->value])
            ->whereNull('read_at')->where('created_at', '>=', now()->subSeconds(self::RECENT_SECONDS));
    }

    private function presentation(User $user, object $row): ?array
    {
        $id = (string) $row->id;
        $destination = $row->type === AccountNoticeType::ChatMessage->value
            ? app(ChatNoticeAccess::class)->destination($user, $id, unread: true)
            : (app(AnnouncementNoticeAccess::class)->inboxPresentations($user, [$id])[$id] ?? null);
        if ($destination === null) {
            return null;
        }

        return ['id' => $id, 'type' => (string) $row->type, 'created_at' => Carbon::parse($row->created_at)->utc()->toISOString(), ...$destination];
    }
}
