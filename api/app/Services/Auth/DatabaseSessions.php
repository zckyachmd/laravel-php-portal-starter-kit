<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class DatabaseSessions
{
    public function queryFor(User $user): Builder
    {
        return DB::connection(config('session.connection'))
            ->table((string) config('session.table', 'sessions'))
            ->where('user_id', $user->getKey());
    }

    public function activeFor(User $user): Builder
    {
        abort_unless(config('session.driver') === 'database', 503, 'Account session management is unavailable.');

        return $this->queryFor($user)->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime', 120))->timestamp);
    }

    public function opaqueId(User $user, string $sessionId): string
    {
        return hash_hmac('sha256', 'account-device|'.$user->getKey().'|'.$sessionId, (string) config('app.key'));
    }

    public function revoke(User $user, ?string $except = null): void
    {
        // A credential fingerprint additionally invalidates sessions and pending
        // challenges on the next request, including in-flight old sessions.
        abort_unless(config('session.driver') === 'database' || app()->environment('testing'), 503, 'Account session management is unavailable.');
        $query = $this->queryFor($user);
        if ($except !== null) {
            $query->where('id', '<>', $except);
        }
        $query->delete();
    }
}
