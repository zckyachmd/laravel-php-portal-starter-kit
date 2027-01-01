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

final class SendNewsInvalidation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 5;

    /** @param list<string> $accountIds */
    public function __construct(public array $accountIds, public int $version)
    {
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(): void
    {
        if (! Invalidation::enabled() || $this->accountIds === [] || count($this->accountIds) > 100 || $this->version < 1 || $this->version > 9007199254740990) {
            return;
        }
        $accounts = User::query()->useWritePdo()->whereIn('id', $this->accountIds)->get(['id'])->keyBy('id');
        $seen = 0;
        DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->whereIn('user_id', $this->accountIds)->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->select(['id', 'user_id'])->chunkById(32, function (Collection $sessions) use ($accounts, &$seen): bool {
                $channels = [];
                foreach ($sessions as $session) {
                    if (++$seen > 512) {
                        $this->publish($channels);

                        return false;
                    }
                    $user = $accounts->get($session->user_id);
                    if ($user instanceof User && is_string($session->id)) {
                        $channels[] = Invalidation::channel($user, $session->id);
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
            Broadcast::connection('reverb')->broadcast($channels, 'portal.invalidate', ['topic' => 'news', 'version' => $this->version]);
        } catch (Throwable) {
            throw new RuntimeException('News invalidation unavailable.');
        }
    }
}
