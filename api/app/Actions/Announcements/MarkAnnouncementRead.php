<?php

namespace App\Actions\Announcements;

use App\Enums\Notifications\AccountNoticeType;
use App\Queries\Announcements\AnnouncementReaderQuery;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Authorized current-scope projection only. No inbox, provider delivery or public route binding. */
final class MarkAnnouncementRead
{
    public function __construct(private readonly AnnouncementReaderQuery $reader) {}

    /** @param list<string> $ids */
    public function execute(Request $request, array $ids): void
    {
        [$visible, $context] = $this->reader->authorizedQuery($request);
        $rows = $visible->whereIn('announcement.id', array_values(array_unique($ids)))->get();
        abort_unless($rows->count() === count(array_unique($ids)), 404);
        $this->reader->assertCurrent($request, $context, array_values(array_unique($ids)));
        $notices = $rows->pluck('owned_notice_id')->filter()->all();
        DB::table('account_notices')->where('user_id', $context['actor'])->where('type', AccountNoticeType::NewsPublished->value)
            ->whereIn('id', $notices)->whereNull('read_at')->update(['read_at' => now()]);
    }
}
