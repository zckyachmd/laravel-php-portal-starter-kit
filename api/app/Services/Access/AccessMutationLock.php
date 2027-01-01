<?php

namespace App\Services\Access;

use Illuminate\Support\Facades\DB;
use LogicException;

final class AccessMutationLock
{
    public static function acquire(): void
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Access mutation requires a transaction.');
        // This write serializes both PostgreSQL row contention and SQLite writers.
        $changed = DB::table('access_locks')->where('id', 1)->increment('sequence');
        abort_unless($changed === 1, 503, 'Access management is unavailable.');
    }
}
