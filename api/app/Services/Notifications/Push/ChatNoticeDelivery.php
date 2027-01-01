<?php

namespace App\Services\Notifications\Push;

use App\Models\User;
use App\Services\Chat\ChatNoticeAccess;
use Illuminate\Support\Facades\Cache;
use Throwable;

final class ChatNoticeDelivery
{
    public function __construct(private readonly ChatNoticeAccess $access) {}

    public function allowed(User $user, string $noticeId): bool
    {
        return $this->access->destination($user, $noticeId, push: true) !== null;
    }

    public function claim(User $user, string $noticeId, string $endpointHash): bool
    {
        try {
            return $this->allowed($user, $noticeId)
                && Cache::store('database')->add('portal:chat-notice:'.$noticeId.':'.$endpointHash, true, 600);
        } catch (Throwable) {
            return false;
        }
    }
}
