<?php

namespace App\News;

use App\Jobs\SendNewsInvalidation;
use App\Realtime\Invalidation;
use App\Services\Settings\RuntimeSettings;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Throwable;

final class NewsInvalidation
{
    public function __construct(private readonly RuntimeSettings $runtime) {}

    /** Current readers plus prior recipients receive a neutral signal, including revoked readers' own channels. */
    public function affected(Builder $accounts): void
    {
        $clock = $this->runtime->revision('announcements_content', true)['version'];
        $version = $this->runtime->advance('announcements_content', $clock);
        if (! Invalidation::enabled()) {
            return;
        }
        $accounts->chunkById(100, function (Collection $rows) use ($version): void {
            $ids = $rows->pluck('id')->map(fn ($id): int => (int) $id)->all();
            if ($ids === []) {
                return;
            }
            DB::afterCommit(static function () use ($ids, $version): void {
                try {
                    Bus::dispatch(new SendNewsInvalidation($ids, $version));
                } catch (Throwable) {
                    // Focus/reconnect refresh remains available, no transport details recorded.
                }
            });
        }, 'users.id', 'id');
    }
}
