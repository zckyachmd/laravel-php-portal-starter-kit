<?php

namespace App\Realtime;

use App\Jobs\SendRealtimeInvalidation;
use App\Models\User;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

final class Invalidation
{
    public static function enabled(): bool
    {
        return config('realtime.enabled') === true
            && config('session.driver') === 'database'
            && config('broadcasting.default') === 'reverb'
            && filled(config('broadcasting.connections.reverb.key'))
            && filled(config('broadcasting.connections.reverb.secret'))
            && filled(config('broadcasting.connections.reverb.app_id'));
    }

    public static function channel(User $user, string $sessionId): string
    {
        return 'private-portal.'.hash_hmac('sha256', 'realtime:'.$user->getKey().':'.$sessionId, (string) config('app.key'));
    }

    public function afterCommit(User $actor, InvalidationTopic $topic, int $version): void
    {
        if (! self::enabled()) {
            return;
        }

        $accountId = (int) $actor->getKey();
        DB::afterCommit(static function () use ($accountId, $topic, $version): void {
            try {
                Bus::dispatch(new SendRealtimeInvalidation($accountId, $topic, $version));
            } catch (Throwable) {
                Log::warning('Realtime invalidation enqueue unavailable.');
            }
        });
    }
}
