<?php

namespace App\Actions\Announcements;

use Illuminate\Support\Facades\DB;

final class StoreAnnouncementReadReceipt
{
    public function execute(string $id, int $generation, string $userId): void
    {
        DB::statement('INSERT INTO announcement_recipients (announcement_id, publish_generation, user_id, snapshot, first_read_at)
            VALUES (?, ?, ?, ?, ?) ON CONFLICT (announcement_id, publish_generation, user_id)
            DO UPDATE SET first_read_at = excluded.first_read_at WHERE announcement_recipients.first_read_at IS NULL',
            [$id, $generation, $userId, false, now()]);
    }
}
