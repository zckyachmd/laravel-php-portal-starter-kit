<?php

namespace App\Services\Realtime;

use App\Enums\Realtime\InvalidationTopic;
use App\Jobs\SendRealtimeInvalidation;
use App\Models\User;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

final class Invalidation
{
    /** @phpstan-impure Reads current runtime configuration; recheck before transport. */
    public static function enabled(): bool
    {
        return config('realtime.enabled') === true
            && config('session.driver') === 'database'
            && config('broadcasting.default') === 'reverb'
            && filled(config('broadcasting.connections.reverb.key'))
            && filled(config('broadcasting.connections.reverb.secret'))
            && filled(config('broadcasting.connections.reverb.app_id'));
    }

    /** @return array{key: string, host: string, port: int, scheme: string, path: string}|null */
    public static function publicEndpoint(): ?array
    {
        if (! self::enabled()) {
            return null;
        }
        $app = parse_url((string) config('app.url'));
        $key = config('broadcasting.connections.reverb.key');
        $host = config('realtime.public_host') ?? config('broadcasting.connections.reverb.options.host');
        $port = filter_var(config('realtime.public_port') ?? config('broadcasting.connections.reverb.options.port'), FILTER_VALIDATE_INT);
        $scheme = config('realtime.public_scheme') ?? config('broadcasting.connections.reverb.options.scheme');
        $path = config('realtime.public_path');
        if (! is_array($app) || ! isset($app['scheme'], $app['host']) || isset($app['user']) || isset($app['pass'])
            || ! is_string($host) || preg_match('/\\A[a-z0-9.-]+\\z/D', $host) !== 1
            || ! is_string($key) || preg_match('/\\A[A-Za-z0-9_-]{1,128}\\z/D', $key) !== 1
            || $port === false || $port < 1 || $port > 65535
            || ! in_array($scheme, ['http', 'https'], true) || $app['scheme'] !== $scheme
            || ! is_string($path) || ($path !== '' && preg_match('#\\A(?:/[a-z0-9][a-z0-9_-]*)+\\z#D', $path) !== 1)) {
            return null;
        }
        $local = in_array($app['host'], ['localhost', '127.0.0.1'], true);
        if ($local) {
            if (! in_array($host, ['localhost', '127.0.0.1'], true)) {
                return null;
            }
        } elseif ($scheme !== 'https' || $host !== $app['host'] || $port !== ($app['port'] ?? 443)) {
            return null;
        }

        return ['key' => $key, 'host' => $host, 'port' => $port, 'scheme' => $scheme, 'path' => $path];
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

        $accountId = (string) $actor->getKey();
        DB::afterCommit(static function () use ($accountId, $topic, $version): void {
            try {
                Bus::dispatch(new SendRealtimeInvalidation($accountId, $topic, $version));
            } catch (Throwable) {
                Log::warning('Realtime invalidation enqueue unavailable.');
            }
        });
    }
}
