<?php

namespace App\Services\Realtime;

use App\Jobs\SendPresenceInvalidation;
use App\Models\User;
use App\Services\Auth\PortalSession;
use Illuminate\Cache\Repository;
use Illuminate\Contracts\Cache\LockProvider;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

final class Presence
{
    private const TTL = 90;

    public const MAX_ACCOUNT_BATCH = 200;

    private const AGGREGATE_TTL = 3;

    // Retain only the server-observed heartbeat instant after the active tab
    // records expire. Never retain session or tab records beyond their TTL.
    private const LAST_SEEN_TTL = 7 * 24 * 60 * 60;

    private const MAX_TABS = 12;

    private const SESSION_BUDGET = 2048;

    public function __construct(private readonly PortalSession $portal) {}

    public function enabled(): bool
    {
        if (config('realtime.presence_enabled') !== true || Invalidation::publicEndpoint() === null) {
            return false;
        }
        $store = config('realtime.presence_store');
        if ($store === 'array') {
            return app()->environment('testing');
        }
        if ($store === 'file') {
            $path = config('cache.stores.file.path');

            return is_string($path) && is_dir($path) && is_readable($path) && is_writable($path);
        }

        return $store === 'redis' && (string) config('app.key') !== '';
    }

    private function cache(): Repository
    {
        $store = (string) config('realtime.presence_store');
        $cache = Cache::store($store === 'redis' ? 'redis_ephemeral' : $store);
        if (! $cache instanceof Repository) {
            throw new \RuntimeException('Presence cache unavailable.');
        }

        return $cache;
    }

    private function digest(string $value): string
    {
        return hash_hmac('sha256', 'presence:v1:'.$value, (string) config('app.key'));
    }

    private function accountKey(string $id): string
    {
        return 'portal:presence:'.$this->digest('account:'.$id);
    }

    /** @return array<string,array{session:string,expires:int,focused:bool}> */
    private function activeTabs(mixed $value, int $now): array
    {
        if (! is_array($value)) {
            return [];
        }
        $result = [];
        foreach (array_slice($value, 0, self::MAX_TABS, true) as $key => $tab) {
            if (is_string($key) && is_array($tab) && is_string($tab['session'] ?? null)
                && is_int($tab['expires'] ?? null) && $tab['expires'] > $now
                && $tab['expires'] <= $now + self::TTL && is_bool($tab['focused'] ?? null)) {
                $result[$key] = $tab;
            }
        }

        return $result;
    }

    /**
     * Only matching heartbeat hashes are checked against existing session rows.
     * No session ID, IP, last-active timestamp or tab ID leaves this service.
     *
     * @param  array<string,array<string,array{session:string,expires:int,focused:bool}>>  $tabs
     * @return array<string,array<string,true>>
     */
    private function admittedSessions(array $tabs): array
    {
        $ids = array_keys(array_filter($tabs));
        if ($ids === []) {
            return [];
        }
        $wanted = [];
        foreach ($tabs as $account => $records) {
            foreach ($records as $record) {
                $wanted[$account][$record['session']] = true;
            }
        }
        $users = User::query()->useWritePdo()->whereIn('id', $ids)->whereNull('deactivated_at')->whereNotNull('email_verified_at')->get()->keyBy(fn (User $user): string => (string) $user->getKey());
        $sessions = DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->whereIn('user_id', $ids)->where('last_activity', '>', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->select(['id', 'user_id'])->limit(self::SESSION_BUDGET + 1)->get();
        if ($sessions->count() > self::SESSION_BUDGET) {
            throw new \RuntimeException('Presence session budget reached.');
        }
        $valid = [];
        foreach ($sessions as $row) {
            $id = (string) $row->user_id;
            if (! is_string($row->id)) {
                continue;
            }
            $hash = $this->digest('session:'.$row->id);
            $user = $users->get($id);
            if (isset($wanted[$id][$hash]) && $user instanceof User && RealtimeSession::admittedState($user, $row->id, $this->portal) !== null) {
                $valid[$id][$hash] = true;
            }
        }

        return $valid;
    }

    /** @param array<string,array{session:string,expires:int,focused:bool}> $tabs */
    private function state(array $tabs): string
    {
        foreach ($tabs as $tab) {
            if ($tab['focused']) {
                return 'online';
            }
        }

        return $tabs === [] ? 'offline' : 'idle';
    }

    /** @param list<string> $accountIds @return array<string,string> */
    public function states(array $accountIds): array
    {
        return array_map(fn (array $snapshot): string => $snapshot['state'], $this->snapshots($accountIds));
    }

    /**
     * @param  list<string>  $accountIds
     * @return array<string,array{state:string,last_seen_at:?string}>
     */
    public function snapshots(array $accountIds): array
    {
        $ids = array_values(array_unique($accountIds));
        $unknown = array_fill_keys($ids, ['state' => 'unknown', 'last_seen_at' => null]);
        if ($ids === [] || count($ids) > self::MAX_ACCOUNT_BATCH || ! $this->enabled()) {
            return $unknown;
        }
        try {
            $now = now()->timestamp;
            $keys = [];
            foreach ($ids as $id) {
                $key = $this->accountKey($id);
                $keys[] = $key;
                $keys[] = $key.':seen';
            }
            $records = $this->cache()->many($keys);
            $tabs = [];
            foreach ($ids as $id) {
                $tabs[$id] = $this->activeTabs($records[$this->accountKey($id)] ?? null, $now);
            }
            $sessions = $this->admittedSessions($tabs);
            $snapshots = [];
            foreach ($tabs as $id => $entries) {
                $state = $this->state(array_filter($entries, fn (array $entry): bool => isset($sessions[$id][$entry['session']])));
                $history = $records[$this->accountKey((string) $id).':seen'] ?? null;
                $seen = is_array($history) ? ($history['at'] ?? null) : null;
                $snapshots[$id] = [
                    'state' => $state,
                    'last_seen_at' => $state === 'offline' && is_int($seen) && $seen <= $now && $seen > $now - self::LAST_SEEN_TTL
                        ? Carbon::createFromTimestampUTC($seen)->toISOString()
                        : null,
                ];
            }

            return $snapshots;
        } catch (Throwable) {
            return $unknown;
        }
    }

    /**
     * Aggregate only a complete, already-authorized cohort. The caller selects
     * identities and a scope/revision marker server-side, never from request input.
     * Cache only the count for concurrent dashboard viewers, not account states.
     *
     * @param  list<string>  $accountIds
     */
    public function onlineCount(array $accountIds, string $scopeRevision): ?int
    {
        $ids = array_values(array_unique($accountIds));
        if (! $this->enabled() || count($ids) > self::MAX_ACCOUNT_BATCH) {
            return null;
        }
        if ($ids === []) {
            return 0;
        }
        sort($ids, SORT_STRING);
        try {
            $key = 'portal:presence:aggregate:'.$this->digest($scopeRevision.':'.implode(',', $ids));
            $cache = $this->cache();
            $cached = $cache->get($key);
            if (is_array($cached) && array_key_exists('count', $cached)) {
                $count = $cached['count'];

                return is_int($count) && $count >= 0 && $count <= count($ids) ? $count : null;
            }
            $states = $this->states($ids);
            $count = count($states) === count($ids) && ! in_array('unknown', $states, true)
                ? count(array_filter($states, fn (string $state): bool => $state === 'online')) : null;
            $cache->put($key, ['count' => $count], self::AGGREGATE_TTL);

            return $count;
        } catch (Throwable) {
            return null;
        }
    }

    /** A heartbeat may describe only the current authenticated account and tab. */
    public function beat(User $actor, string $sessionId, string $clientId, bool $focused): bool
    {
        if (! $this->enabled()) {
            return false;
        }
        try {
            $id = (string) $actor->getKey();
            $cache = $this->cache();
            $store = $cache->getStore();
            if (! $store instanceof LockProvider) {
                return false;
            }
            $key = $this->accountKey($id);
            $changed = $store->lock($key.':lock', 5)->block(1, function () use ($cache, $key, $id, $sessionId, $clientId, $focused): bool {
                $now = now()->timestamp;
                $tabs = $this->activeTabs($cache->get($key), $now);
                $sessions = $this->admittedSessions([$id => $tabs]);
                $sessionHash = $this->digest('session:'.$sessionId);
                // The controller has already rechecked this request's current session;
                // Laravel saves the session again after the response.
                $sessions[$id][$sessionHash] = true;
                $tabs = array_filter($tabs, fn (array $tab): bool => isset($sessions[$id][$tab['session']]));
                $previous = $this->state($tabs);
                $tabKey = $this->digest('tab:'.$sessionId.':'.$clientId);
                unset($tabs[$tabKey]);
                $tabs[$tabKey] = ['session' => $sessionHash, 'expires' => $now + self::TTL, 'focused' => $focused];
                $tabs = array_slice($tabs, -self::MAX_TABS, null, true);
                if (! $cache->put($key, $tabs, self::TTL)) {
                    throw new \RuntimeException('Presence cache unavailable.');
                }

                // The endpoint already admitted this exact account/session. This
                // is the accepted heartbeat time, not the session last_activity.
                try {
                    $cache->put($key.':seen', ['at' => $now], self::LAST_SEEN_TTL);
                } catch (Throwable) {
                    // Presence can remain available without historical detail.
                }

                return $previous !== $this->state($tabs);
            });
            if ($changed && $cache->add($key.':notify', true, 3)) {
                try {
                    // Deliver one neutral event after the coalescing window.
                    // The viewer reads the latest state, including a rapid trailing edge.
                    Bus::dispatch((new SendPresenceInvalidation($id, now()->getTimestampMs()))->delay(3));
                } catch (Throwable) {
                    // Viewers still reconcile authoritative API state periodically.
                }
            }

            return true;
        } catch (Throwable) {
            return false;
        }
    }
}
