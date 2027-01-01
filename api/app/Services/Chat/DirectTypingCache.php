<?php

namespace App\Services\Chat;

use App\Services\Realtime\Presence;
use Illuminate\Cache\Repository;
use Illuminate\Contracts\Cache\LockProvider;
use Illuminate\Support\Facades\Cache;
use Throwable;

/** Bounded short-lived state per account; only keyed hashes and expiry are cached. */
final class DirectTypingCache
{
    public const TTL_SECONDS = 5;

    private const MAX_SIGNALS = 12;

    public function __construct(private readonly Presence $presence) {}

    public function enabled(): bool
    {
        return $this->presence->enabled();
    }

    public function digest(string $value): string
    {
        return hash_hmac('sha256', 'chat-typing:v1:'.$value, (string) config('app.key'));
    }

    private function key(string $account): string
    {
        return 'portal:chat-typing:'.$this->digest('account:'.$account);
    }

    private function repository(): Repository
    {
        $cache = Cache::store((string) config('realtime.presence_store'));
        if (! $cache instanceof Repository) {
            throw new \RuntimeException('Typing cache unavailable.');
        }

        return $cache;
    }

    /** @return array<string,array{context:string,session:string,expires:int}> */
    private function active(mixed $value, int $now): array
    {
        if (! is_array($value)) {
            return [];
        }
        $result = [];
        foreach (array_slice($value, -self::MAX_SIGNALS, null, true) as $key => $entry) {
            if (is_string($key) && is_array($entry) && is_string($entry['context'] ?? null) && is_string($entry['session'] ?? null)
                && is_int($entry['expires'] ?? null) && $entry['expires'] > $now && $entry['expires'] <= $now + self::TTL_SECONDS) {
                $result[$key] = ['context' => $entry['context'], 'session' => $entry['session'], 'expires' => $entry['expires']];
            }
        }

        return $result;
    }

    /** Return true only on a visible state transition. A tab never clears other tabs. */
    public function change(string $account, string $context, string $session, string $clientId, bool $active): bool
    {
        if (! $this->enabled()) {
            return false;
        }
        try {
            $cache = $this->repository();
            $store = $cache->getStore();
            if (! $store instanceof LockProvider) {
                return false;
            }
            $key = $this->key($account);
            $sessionHash = $this->digest('session:'.$session);
            $slot = $this->digest('slot:'.$context.':'.$sessionHash.':'.$clientId);

            return $store->lock($key.':lock', 2)->get(function () use ($cache, $key, $context, $sessionHash, $slot, $active): bool {
                $now = now()->timestamp;
                $entries = $this->active($cache->get($key), $now);
                $before = array_filter($entries, fn (array $entry): bool => $entry['context'] === $context) !== [];
                unset($entries[$slot]);
                if ($active) {
                    $entries[$slot] = ['context' => $context, 'session' => $sessionHash, 'expires' => $now + self::TTL_SECONDS];
                }
                $entries = array_slice($entries, -self::MAX_SIGNALS, null, true);
                $written = $entries === [] ? $cache->forget($key) : $cache->put($key, $entries, self::TTL_SECONDS);
                $after = array_filter($entries, fn (array $entry): bool => $entry['context'] === $context) !== [];

                return $written && $before !== $after;
            }) === true;
        } catch (Throwable) {
            return false;
        }
    }

    /** @return array<string,int> Session digests mapped to maximum exact-context expiry. */
    public function sessions(string $account, string $context): array
    {
        if (! $this->enabled()) {
            return [];
        }
        try {
            $result = [];
            foreach ($this->active($this->repository()->get($this->key($account)), now()->timestamp) as $entry) {
                if ($entry['context'] === $context) {
                    $result[$entry['session']] = max($result[$entry['session']] ?? 0, $entry['expires']);
                }
            }

            return $result;
        } catch (Throwable) {
            return [];
        }
    }
}
