<?php

namespace App\Jobs;

use App\Access\AccessMutationLock;
use App\Auth\PortalSession;
use App\Chat\Admission\ChatAdmissionSnapshot;
use App\Chat\Admission\ChatParticipantIdentity;
use App\Chat\Admission\ChatParticipantWindows;
use App\Chat\ChatDirectConversationQuery;
use App\Chat\ChatScope;
use App\Chat\Messaging\ChatDirectRecipientAuthority;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPolicy;
use App\Realtime\Invalidation;
use App\Realtime\RealtimeSession;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;

/** Ephemeral, encrypted, metadata-only reminder for the exact peer's current admitted sessions. */
final class SendChatInvalidation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 5;

    public function __construct(
        public TeamsMode $mode,
        public ?string $team,
        public string $author,
        public string $conversation,
        public string $message,
        public int $authorEpoch,
        public int $peerEpoch,
        public int $version,
        public string $state,
        public int $issuedAt,
    ) {
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(PortalSession $portal, InstallationProfile $profile, AddonPolicy $policy, RuntimeSettings $settings, ChatDirectConversationQuery $conversations, ChatParticipantWindows $windows, ChatDirectRecipientAuthority $recipients): void
    {
        $now = now()->timestamp;
        if (! Invalidation::enabled() || $this->issuedAt > $now || $now - $this->issuedAt > 60 || ! in_array($this->state, ['active', 'deleted'], true)) {
            return;
        }
        try {
            $channels = DB::transaction(function () use ($portal, $profile, $policy, $settings, $conversations, $windows, $recipients): array {
                AccessMutationLock::acquire();
                if ($profile->verifyMarker() !== $this->mode) {
                    return [];
                }
                $settings->revision('chat', true);
                $policy->requireEnabled(AddonKey::Chat);
                $current = $settings->read(ChatSettings::class);
                if (! $current->enabled || ! $current->dm_enabled || $current->recipient_policy !== 'all_eligible') {
                    return [];
                }
                $scope = ChatScope::forMode($this->mode, $this->team);
                $author = new ChatParticipantIdentity($scope, $this->author);
                $conversation = $conversations->lock($author, $this->conversation);
                $recipients->requireEligibleAccountLocked($author, send: true);
                $authorWindow = $windows->currentDirectLocked($author, $conversation->id, $this->authorEpoch);
                $peer = $recipients->requireEligibleAccountLocked($conversation->peer);
                $peerWindow = $windows->currentDirectLocked($conversation->peer, $conversation->id, $this->peerEpoch);
                $message = DB::table('chat_messages')->useWritePdo()->where('conversation_id', $conversation->id)->where('id', $this->message)
                    ->where('author_participant_id', $authorWindow->participantId)->where('author_epoch', $this->authorEpoch)
                    ->where('version', $this->version)->where('state', $this->state)->where('expires_at', '>', now())->first(['sequence']);
                if ($message === null) {
                    return [];
                }
                $sequence = ChatAdmissionSnapshot::counter($message->sequence, false);
                if ($sequence > $conversation->lastSequence || ! $authorWindow->window->contains($sequence) || ! $peerWindow->window->contains($sequence)) {
                    return [];
                }
                $sessions = DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
                    ->where('user_id', $peer->getKey())->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)
                    ->orderByDesc('last_activity')->orderBy('id')->limit(32)->get(['id']);
                $channels = [];
                foreach ($sessions as $session) {
                    if (! is_string($session->id)) {
                        continue;
                    }
                    $admitted = RealtimeSession::admittedState($peer, $session->id, $portal);
                    if ($admitted !== null && ($this->mode === TeamsMode::TeamWorkspace || $admitted === 'authenticated')) {
                        $channels[] = Invalidation::channel($peer, $session->id);
                    }
                }

                return $channels;
            });
        } catch (Throwable) {
            // Revocation, unready configuration and stale generation or malformed rows suppress.
            return;
        }
        if ($channels === [] || ! Invalidation::enabled()) {
            return;
        }
        try {
            // Release DB/authority locks before transport. Payload discloses no message/scope metadata.
            Broadcast::connection('reverb')->broadcast($channels, 'portal.invalidate', ['topic' => 'chat']);
        } catch (Throwable) {
            throw new RuntimeException('Chat invalidation unavailable.');
        }
    }
}
