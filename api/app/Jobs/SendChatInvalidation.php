<?php

namespace App\Jobs;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Direct\ChatDirectRecipientAuthority;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Realtime\Invalidation;
use App\Services\Realtime\RealtimeSession;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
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

    public string $mode;

    public function __construct(
        TeamsMode $mode,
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
        $this->mode = $mode->value;
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(PortalSession $portal, InstallationProfile $profile, AddonPolicy $policy, RuntimeSettings $settings, ChatDirectConversationQuery $conversations, ChatParticipantWindows $windows, ChatDirectRecipientAuthority $recipients): void
    {
        $mode = TeamsMode::tryFrom($this->mode);
        $now = now()->timestamp;
        if ($mode === null || ! Invalidation::enabled() || $this->issuedAt > $now || $now - $this->issuedAt > 60 || ! in_array($this->state, ['active', 'deleted'], true)) {
            return;
        }
        try {
            $channels = DB::transaction(function () use ($portal, $profile, $policy, $settings, $conversations, $windows, $recipients, $mode): array {
                AccessMutationLock::acquire();
                if ($profile->verifyMarker() !== $mode) {
                    return [];
                }
                $settings->revision('chat', true);
                $policy->requireEnabled(AddonKey::Chat);
                $current = $settings->read(ChatSettings::class);
                if (! $current->enabled || ! $current->dm_enabled || $current->recipient_policy !== 'all_eligible') {
                    return [];
                }
                $scope = ChatScope::forMode($mode, $this->team);
                $author = new ChatParticipantIdentity($scope, $this->author);
                $conversation = $conversations->lock($author, $this->conversation);
                $recipients->requireEligibleAccountLocked($author, send: true);
                $authorWindow = $windows->currentDirectLocked($author, $conversation->id, $this->authorEpoch);
                $peer = $recipients->requireEligibleAccountLocked($conversation->peer);
                $peerWindow = $windows->currentDirectLocked($conversation->peer, $conversation->id, $this->peerEpoch);
                $message = DB::table('chat_conversation_messages')->useWritePdo()->where('conversation_id', $conversation->id)->where('id', $this->message)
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
                    if ($admitted !== null && ($mode === TeamsMode::TeamWorkspace || $admitted === 'authenticated')) {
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
