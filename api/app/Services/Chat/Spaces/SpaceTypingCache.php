<?php

namespace App\Services\Chat\Spaces;

use App\Services\Chat\DirectTypingCache;
use Illuminate\Cache\Repository;
use Illuminate\Contracts\Cache\LockProvider;
use Illuminate\Support\Facades\Cache;
use Throwable;

/** Bounded per-room temporary hashed session hints; no content or identity is stored in clear. */
final class SpaceTypingCache
{
    private const MAX_SLOTS = 12;

    public function __construct(private readonly DirectTypingCache $typing) {}

    public function enabled(): bool
    {
        return $this->typing->enabled();
    }

    public function digest(string $value): string
    {
        return $this->typing->digest('space:'.$value);
    }

    private function key(string $context): string
    {
        return 'portal:space-typing:'.$context;
    }

    private function repository(): Repository
    {
        $cache = Cache::store((string) config('realtime.presence_store'));
        if (! $cache instanceof Repository) {
            throw new \RuntimeException('Typing cache unavailable.');
        }

        return $cache;
    }

    /** @return array<string,array{participant:string,session:string,expires:int}> */
    private function active(mixed $value, int $now): array
    {
        if (! is_array($value)) {
            return [];
        }
        $result = [];
        foreach (array_slice($value, -self::MAX_SLOTS, null, true) as $key => $entry) {
            if (is_string($key) && is_array($entry) && is_string($entry['participant'] ?? null) && is_string($entry['session'] ?? null)
                && is_int($entry['expires'] ?? null) && $entry['expires'] > $now && $entry['expires'] <= $now + DirectTypingCache::TTL_SECONDS) {
                $result[$key] = ['participant' => $entry['participant'], 'session' => $entry['session'], 'expires' => $entry['expires']];
            }
        }

        return $result;
    }

    public function change(string $context, string $participant, string $session, string $clientId, bool $active): void
    {
        if (! $this->enabled()) {
            return;
        }
        try {
            $cache = $this->repository();
            $store = $cache->getStore();
            if (! $store instanceof LockProvider) {
                return;
            }
            $key = $this->key($context);
            $sessionHash = $this->digest('session:'.$session);
            $slot = $this->digest('slot:'.$participant.':'.$sessionHash.':'.$clientId);
            $store->lock($key.':lock', 2)->get(function () use ($cache, $key, $participant, $sessionHash, $slot, $active): void {
                $now = now()->timestamp;
                $entries = $this->active($cache->get($key), $now);
                unset($entries[$slot]);
                if ($active) {
                    $entries[$slot] = ['participant' => $participant, 'session' => $sessionHash, 'expires' => $now + DirectTypingCache::TTL_SECONDS];
                }
                $entries = array_slice($entries, -self::MAX_SLOTS, null, true);
                if ($entries === []) {
                    $cache->forget($key);
                } else {
                    $cache->put($key, $entries, DirectTypingCache::TTL_SECONDS);
                }
            });
        } catch (Throwable) {
            // Presence cache is optional. Never synthesize typing.
        }
    }

    /** @return array<string,array<string,int>> Participant digest => session digest => expiry. */
    public function candidates(string $context): array
    {
        if (! $this->enabled()) {
            return [];
        }
        try {
            $result = [];
            foreach ($this->active($this->repository()->get($this->key($context)), now()->timestamp) as $entry) {
                $result[$entry['participant']][$entry['session']] = max($result[$entry['participant']][$entry['session']] ?? 0, $entry['expires']);
            }

            return $result;
        } catch (Throwable) {
            return [];
        }
    }
}
