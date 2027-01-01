<?php

namespace App\Jobs;

use App\Models\User;
use App\Services\Realtime\Invalidation;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;

final class SendAuthorizationInvalidation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    private const SESSION_BUDGET = 512;

    public int $tries = 1;

    public int $timeout = 5;

    /** @param list<string> $accountIds */
    public function __construct(public array $accountIds)
    {
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(): void
    {
        if (! Invalidation::enabled() || $this->accountIds === [] || count($this->accountIds) > 100) {
            return;
        }
        $accounts = User::query()->useWritePdo()->whereIn('id', $this->accountIds)
            ->get(['id', 'access_revision'])->keyBy('id');
        $seen = 0;
        // This is an account's own previously authorized channel, not a data
        // subscription. Even an account that just lost admission must receive
        // the neutral recheck signal. Never read the session payload or send IDs.
        DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->whereIn('user_id', $this->accountIds)
            ->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->select(['id', 'user_id'])->chunkById(32, function (Collection $sessions) use ($accounts, &$seen): bool {
                $channels = [];
                foreach ($sessions as $session) {
                    if (++$seen > self::SESSION_BUDGET) {
                        $this->publish($channels);

                        return false;
                    }
                    $account = $accounts->get($session->user_id);
                    if (! $account instanceof User || ! is_string($session->id)) {
                        continue;
                    }
                    $version = (int) $account->access_revision;
                    if ($version < 1 || $version > 9007199254740991) {
                        continue;
                    }
                    $channels[$version][] = Invalidation::channel($account, $session->id);
                }
                $this->publish($channels);

                return true;
            });
    }

    /** @param array<int,list<string>> $channels */
    private function publish(array $channels): void
    {
        foreach ($channels as $version => $targets) {
            try {
                Broadcast::connection('reverb')->broadcast($targets, 'portal.invalidate', ['topic' => 'authorization', 'version' => $version]);
            } catch (Throwable) {
                throw new RuntimeException('Authorization invalidation unavailable.');
            }
        }
    }
}
