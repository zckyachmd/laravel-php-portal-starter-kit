<?php

namespace App\Services\Notifications;

use App\Models\User;
use App\Queries\Notifications\AccountNoticeQuery;

final class AccountNoticeReadState
{
    public function __construct(private readonly AccountNoticeQuery $notices) {}

    public function markRead(User $user, string $id): void
    {
        $query = $this->notices->bell($user)->where('id', $id);
        abort_unless((clone $query)->exists(), 404);
        $query->whereNull('read_at')->update(['read_at' => now()]);
    }

    public function markAllRead(User $user): void
    {
        $this->notices->bell($user)->whereNull('read_at')->update(['read_at' => now()]);
    }
}
