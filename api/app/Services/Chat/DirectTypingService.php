<?php

namespace App\Services\Chat;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatConversationKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\User;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Direct\ChatDirectRecipientAuthority;
use App\Services\Realtime\Invalidation;
use App\Services\Realtime\RealtimeSession;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Ephemeral direct typing; authorization is identical to the current direct-chat boundaries. */
final class DirectTypingService
{
    public function __construct(
        private readonly ChatCurrentAuthority $authority,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectRecipientAuthority $recipients,
        private readonly DirectTypingCache $cache,
        private readonly PortalSession $portal,
    ) {}

    private function context(ChatParticipantIdentity $author, ChatParticipantIdentity $peer, string $conversation, int $authorEpoch, int $peerEpoch): string
    {
        return $this->cache->digest(json_encode([$author->scope->mode->value, $author->scope->teamId, $conversation, $author->id, $authorEpoch, $peer->id, $peerEpoch], JSON_THROW_ON_ERROR));
    }

    /** @return list<string> Only current admitted sessions for the exact account, bounded. */
    private function sessions(User $user, TeamsMode $mode): array
    {
        $rows = DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->where('user_id', $user->getKey())->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->orderByDesc('last_activity')->orderBy('id')->limit(32)->get(['id']);
        $sessions = [];
        foreach ($rows as $row) {
            if (! is_string($row->id)) {
                continue;
            }
            $state = RealtimeSession::admittedState($user, $row->id, $this->portal);
            if ($state !== null && ($mode === TeamsMode::TeamWorkspace || $state === 'authenticated')) {
                $sessions[] = $row->id;
            }
        }

        return $sessions;
    }

    public function write(Request $request, ChatScope $scope, string $conversationId, int $epoch, string $clientId, bool $active): void
    {
        try {
            $channels = DB::transaction(function () use ($request, $scope, $conversationId, $epoch, $clientId, $active): array {
                AccessMutationLock::acquire();
                $author = $this->authority->requireSendLocked($request, $scope, ChatConversationKind::Direct);
                $conversation = $this->conversations->lock($author, $conversationId);
                $this->windows->currentDirectLocked($author, $conversation->id, $epoch);
                $peerWindow = $this->recipients->requireLocked($conversation);
                $sender = $this->recipients->requireEligibleAccountLocked($author, send: true);
                $peer = $this->recipients->requireEligibleAccountLocked($conversation->peer);
                if (! $this->cache->enabled() || ! in_array($request->session()->getId(), $this->sessions($sender, $scope->mode), true)) {
                    return [];
                }
                $context = $this->context($author, $conversation->peer, $conversation->id, $epoch, $peerWindow->window->epoch);
                if (! $this->cache->change((string) $sender->getKey(), $context, $request->session()->getId(), $clientId, $active)) {
                    return [];
                }

                return array_map(fn (string $session): string => Invalidation::channel($peer, $session), $this->sessions($peer, $scope->mode));
            });
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
        if ($channels !== [] && Invalidation::enabled()) {
            try {
                // Neutral signal only, outside the database lock. Never queue typing metadata.
                Broadcast::connection('reverb')->broadcast($channels, 'portal.invalidate', ['topic' => 'chat-typing']);
            } catch (Throwable) {
                // Typing is a best-effort hint; no delivery or persistent event is promised.
            }
        }
    }

    /** @return array{typing:bool,expires_in_ms:int} */
    public function read(Request $request, ChatScope $scope, string $conversationId, int $epoch): array
    {
        try {
            return DB::transaction(function () use ($request, $scope, $conversationId, $epoch): array {
                AccessMutationLock::acquire();
                $viewer = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);
                $conversation = $this->conversations->lock($viewer, $conversationId);
                $this->windows->currentDirectLocked($viewer, $conversation->id, $epoch);
                $peerWindow = $this->recipients->requireLocked($conversation);
                $peer = $this->recipients->requireEligibleAccountLocked($conversation->peer, send: true);
                $context = $this->context($conversation->peer, $viewer, $conversation->id, $peerWindow->window->epoch, $epoch);
                $candidates = $this->cache->sessions((string) $peer->getKey(), $context);
                $expiry = 0;
                if ($candidates !== []) {
                    foreach ($this->sessions($peer, $scope->mode) as $session) {
                        $expiry = max($expiry, $candidates[$this->cache->digest('session:'.$session)] ?? 0);
                    }
                }
                $remaining = max(0, min(DirectTypingCache::TTL_SECONDS, $expiry - now()->timestamp)) * 1000;

                return ['typing' => $remaining > 0, 'expires_in_ms' => $remaining];
            });
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
    }
}
