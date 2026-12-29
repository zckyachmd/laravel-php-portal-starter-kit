<?php

namespace App\Realtime;

use App\Auth\PortalSession;
use App\Jobs\SendPresenceInvalidation;
use App\Models\User;
use Illuminate\Cache\Repository;
use Illuminate\Contracts\Cache\LockProvider;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

final class Presence
{
    private const TTL = 90;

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

        return $store === 'redis';
    }

    private function cache(): Repository
    {
        $cache = Cache::store((string) config('realtime.presence_store'));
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
        $ids = array_values(array_unique($accountIds));
        $unknown = array_fill_keys($ids, 'unknown');
        if ($ids === [] || count($ids) > 200 || ! $this->enabled()) {
            return $unknown;
        }
        try {
            $now = now()->timestamp;
            $keys = array_map(fn (string $id): string => $this->accountKey($id), $ids);
            $records = $this->cache()->many($keys);
            $tabs = [];
            foreach ($ids as $id) {
                $tabs[$id] = $this->activeTabs($records[$this->accountKey($id)] ?? null, $now);
            }
            $sessions = $this->admittedSessions($tabs);
            $states = [];
            foreach ($tabs as $id => $entries) {
                $states[$id] = $this->state(array_filter($entries, fn (array $entry): bool => isset($sessions[$id][$entry['session']])));
            }

            return $states;
        } catch (Throwable) {
            return $unknown;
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

                return $previous !== $this->state($tabs);
            });
            if ($changed && $cache->add($key.':notify', true, 3)) {
                try {
                    // Deliver one neutral event after the coalescing window.
                    // The viewer reads the latest state, including a rapid trailing edge.
                    Bus::dispatch((new SendPresenceInvalidation((int) $id, now()->getTimestampMs()))->delay(3));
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
