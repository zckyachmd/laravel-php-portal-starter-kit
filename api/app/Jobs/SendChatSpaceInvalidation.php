<?php

namespace App\Jobs;

use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Spaces\ChatSpaceDeliveryAuthority;
use App\Services\Realtime\Invalidation;
use App\Services\Realtime\RealtimeSession;
use App\Support\Chat\ChatScope;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Neutral existing account-session invalidation only, no space channel or content broadcast. */
final class SendChatSpaceInvalidation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public string $kind;

    /** @param list<array{id:string,epoch:int}> $recipients */
    public function __construct(public string $team, ChatSpaceKind $kind, public string $author, public string $space, public string $message, public int $authorEpoch, public int $version, public string $state, public int $issuedAt, public array $recipients)
    {
        $this->kind = $kind->value;
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(PortalSession $portal, ChatSpaceDeliveryAuthority $authority): void
    {
        $kind = ChatSpaceKind::tryFrom($this->kind);
        $now = now()->timestamp;
        if ($kind === null || ! Invalidation::enabled() || $this->issuedAt > $now || $now - $this->issuedAt > 60 || ! in_array($this->state, ['active', 'deleted'], true) || count($this->recipients) > 200) {
            return;
        }
        foreach (array_chunk($this->recipients, 10) as $batch) {
            if (! Invalidation::enabled() || now()->timestamp - $this->issuedAt > 60) {
                return;
            }
            try {
                $channels = DB::transaction(function () use ($portal, $authority, $batch, $kind): array {
                    AccessMutationLock::acquire();
                    $scope = ChatScope::forMode(TeamsMode::TeamWorkspace, $this->team);
                    [$space, $sequence] = $authority->messageLocked($scope, $kind, $this->space, $this->message, $this->author, $this->authorEpoch, $this->version, $this->state);
                    $channels = [];
                    foreach ($batch as $entry) {
                        $recipient = $authority->recipientLocked($scope, $kind, $space, $entry['id'], $entry['epoch'], $sequence, $this->author);
                        if ($recipient === null) {
                            continue;
                        }
                        [$user] = $recipient;
                        $sessions = DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
                            ->where('user_id', $user->getKey())->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)
                            ->orderByDesc('last_activity')->orderBy('id')->limit(32)->get(['id']);
                        foreach ($sessions as $session) {
                            if (is_string($session->id) && RealtimeSession::admittedState($user, $session->id, $portal) !== null) {
                                $channels[] = Invalidation::channel($user, $session->id);
                            }
                        }
                    }

                    return array_values(array_unique($channels));
                });
                foreach (array_chunk($channels, 100) as $chunk) {
                    Broadcast::connection('reverb')->broadcast($chunk, 'portal.invalidate', ['topic' => 'chat']);
                }
            } catch (Throwable) {
                // Stop on failed authority or transport; durable HTTP polling stays authoritative.
                return;
            }
        }
    }
}
