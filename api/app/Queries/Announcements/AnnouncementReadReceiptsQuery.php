<?php

namespace App\Queries\Announcements;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class AnnouncementReadReceiptsQuery
{
    public static function withCount(Builder $announcements): Builder
    {
        return $announcements->selectSub(
            DB::table('announcement_recipients as receipt')->whereNotNull('receipt.first_read_at')->selectRaw('COUNT(*)')
                ->whereColumn('receipt.announcement_id', 'announcement.id')
                ->whereColumn('receipt.publish_generation', 'announcement.publish_generation'),
            'reader_count',
        );
    }

    public static function query(string $id, int $generation): Builder
    {
        return DB::table('announcement_recipients as receipt')->useWritePdo()
            ->whereNotNull('receipt.first_read_at')->join('users as reader', 'reader.id', '=', 'receipt.user_id')
            ->where('receipt.announcement_id', $id)->where('receipt.publish_generation', $generation)
            ->select('reader.name', 'receipt.first_read_at', 'receipt.user_id');
    }

    /** @return array{name:string,first_read_at:string} */
    public static function project(object $row): array
    {
        $name = trim(preg_replace('/[\p{Cc}]/u', '', (string) $row->name) ?? '');

        return [
            'name' => mb_substr($name, 0, 120),
            'first_read_at' => Carbon::parse($row->first_read_at, 'UTC')->utc()->toIso8601String(),
        ];
    }
}
