<?php

namespace App\Jobs;

use App\Auth\PortalSession;
use App\Models\User;
use App\Realtime\Invalidation;
use App\Realtime\InvalidationTopic;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Http\Request;
use Illuminate\Session\Store;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

final class SendRealtimeInvalidation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    private const BATCH_SIZE = 32;

    // Best-effort bounded delivery; clients retain API refresh fallback.
    private const SESSION_BUDGET = 512;

    public int $tries = 2;

    public int $timeout = 5;

    public int $backoff = 5;

    public function __construct(public int $accountId, public InvalidationTopic $topic, public int $version)
    {
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(PortalSession $portal): void
    {
        if (! Invalidation::enabled()) {
            return;
        }

        $seen = 0;
        // Policy revisions are global, but only currently authorized App Console
        // policy viewers are recipients. Every candidate session is rechecked.
        DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->whereNotNull('user_id')
            ->where('last_activity', '>', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->select(['id', 'user_id'])->chunkById(self::BATCH_SIZE, function (Collection $rows) use ($portal, &$seen): bool {
                $channels = [];
                foreach ($rows as $row) {
                    if (++$seen > self::SESSION_BUDGET) {
                        $this->publish($channels);
                        Log::warning('Realtime delivery budget reached; clients retain API refresh.');

                        return false;
                    }
                    if (! is_string($row->id)) {
                        continue;
                    }
                    $user = User::query()->useWritePdo()->find($row->user_id);
                    if (! $user || ! $user->isActive() || ! $user->hasVerifiedEmail()
                        || ! in_array($this->topic->permission(), $portal->grantedCapabilities($user), true)) {
                        continue;
                    }
                    $store = clone app('session')->driver();
                    if (! $store instanceof Store) {
                        continue;
                    }
                    $store->flush();
                    $store->setId($row->id);
                    $store->start();
                    $request = Request::create('/');
                    $request->setLaravelSession($store);
                    if ((string) $store->get(Auth::guard('web')->getName()) === (string) $user->getKey()
                        && $portal->stateForUser($request, $user) === 'authenticated') {
                        $channels[] = Invalidation::channel($user, $row->id);
                    }
                }
                $this->publish($channels);

                return true;
            });
    }

    /** @param list<string> $channels */
    private function publish(array $channels): void
    {
        if ($channels === []) {
            return;
        }

        try {
            Broadcast::connection('reverb')->broadcast($channels, 'portal.invalidate', [
                'topic' => $this->topic->value,
                'version' => $this->version,
            ]);
        } catch (Throwable) {
            // Never serialize transport exceptions containing signed request parameters.
            throw new RuntimeException('Realtime delivery unavailable.');
        }
    }
}
