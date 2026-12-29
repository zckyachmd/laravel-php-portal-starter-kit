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
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;

final class SendRealtimeInvalidation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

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

        $user = User::query()->useWritePdo()->find($this->accountId);
        if (! $user || ! $user->isActive() || ! $user->hasVerifiedEmail()) {
            return;
        }
        if (! in_array($this->topic->permission(), $portal->grantedCapabilities($user), true)) {
            return;
        }

        $ids = DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->where('user_id', $this->accountId)
            ->where('last_activity', '>', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->latest('last_activity')->limit(32)->pluck('id');

        $channels = [];
        foreach ($ids as $id) {
            if (! is_string($id)) {
                continue;
            }
            // Native session store handles encrypted and serialized database sessions.
            $store = clone app('session')->driver();
            if (! $store instanceof Store) {
                return;
            }
            $store->flush();
            $store->setId($id);
            $store->start();
            $request = Request::create('/');
            $request->setLaravelSession($store);

            if ((string) $store->get(Auth::guard('web')->getName()) === (string) $this->accountId
                && $portal->stateForUser($request, $user) === 'authenticated') {
                $channels[] = Invalidation::channel($user, $id);
            }
        }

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
