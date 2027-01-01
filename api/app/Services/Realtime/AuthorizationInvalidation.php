<?php

namespace App\Services\Realtime;

use App\Jobs\SendAuthorizationInvalidation;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

final class AuthorizationInvalidation
{
    /** @param Builder|EloquentBuilder<User> $accounts */
    public function affected(Builder|EloquentBuilder $accounts): void
    {
        if (! Invalidation::enabled()) {
            return;
        }

        // Capture exact affected IDs before a role/membership mutation detaches them.
        $accounts->select('id')->chunkById(100, function (Collection $rows): void {
            $this->accounts($rows->pluck('id')->map(fn ($id): string => (string) $id)->values()->all());
        });
    }

    /** @param list<string> $accountIds */
    public function accounts(array $accountIds): void
    {
        if ($accountIds === [] || ! Invalidation::enabled()) {
            return;
        }
        DB::afterCommit(static function () use ($accountIds): void {
            try {
                Bus::dispatch(new SendAuthorizationInvalidation($accountIds));
            } catch (Throwable) {
                Log::warning('Authorization invalidation enqueue unavailable.');
            }
        });
    }
}
