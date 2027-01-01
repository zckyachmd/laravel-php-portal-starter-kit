<?php

namespace App\Jobs;

use App\Enums\Realtime\InvalidationTopic;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Realtime\Invalidation;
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

    public string $topic;

    public function __construct(public string $accountId, InvalidationTopic $topic, public int $version)
    {
        $this->topic = $topic->value;
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(PortalSession $portal): void
    {
        $topic = InvalidationTopic::tryFrom($this->topic);
        if ($topic === null || ! Invalidation::enabled()) {
            return;
        }

        $seen = 0;
        // Management policy events remain scoped to authorized App Console viewers.
        // Application presentation is public: other admitted sessions get only a version hint.
        DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->whereNotNull('user_id')
            ->where('last_activity', '>', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->select(['id', 'user_id'])->chunkById(self::BATCH_SIZE, function (Collection $rows) use ($portal, $topic, &$seen): bool {
                $channels = [];
                $presentation = [];
                foreach ($rows as $row) {
                    if (++$seen > self::SESSION_BUDGET) {
                        $this->publish($channels);
                        $this->publish($presentation, 'application-presentation');
                        Log::warning('Realtime delivery budget reached; clients retain API refresh.');

                        return false;
                    }
                    if (! is_string($row->id)) {
                        continue;
                    }
                    $user = User::query()->useWritePdo()->find($row->user_id);
                    if (! $user || ! $user->isActive() || ! $user->hasVerifiedEmail()) {
                        continue;
                    }
                    $canView = in_array($topic->permission(), $portal->grantedCapabilities($user), true);
                    $application = $topic === InvalidationTopic::ApplicationPolicy;
                    if (! $application && ! $canView) {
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
                    if ((string) $store->get(Auth::guard('web')->getName()) !== (string) $user->getKey()) {
                        continue;
                    }
                    $state = $portal->stateForUser($request, $user);
                    if ($state === 'authenticated' && $canView) {
                        $channels[] = Invalidation::channel($user, $row->id);
                    } elseif ($application && in_array($state, ['authenticated', 'team_workspace'], true)) {
                        $presentation[] = Invalidation::channel($user, $row->id);
                    }
                }
                $this->publish($channels);
                $this->publish($presentation, 'application-presentation');

                return true;
            });
    }

    /** @param list<string> $channels */
    private function publish(array $channels, ?string $topic = null): void
    {
        if ($channels === []) {
            return;
        }

        try {
            Broadcast::connection('reverb')->broadcast($channels, 'portal.invalidate', [
                'topic' => $topic ?? $this->topic,
                'version' => $this->version,
            ]);
        } catch (Throwable) {
            // Never serialize transport exceptions containing signed request parameters.
            throw new RuntimeException('Realtime delivery unavailable.');
        }
    }
}
