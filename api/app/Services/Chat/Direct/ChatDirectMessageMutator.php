<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatConversationKind;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\ChatRealtime;
use App\Services\Realtime\Invalidation;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Messaging\ChatMessageMutationPolicy;
use App\Support\Chat\Messaging\ChatMessageMutationReceipt;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use SensitiveParameter;
use Throwable;

/** Current own direct-message action only. No moderation, oversight or delivery. */
final class ChatDirectMessageMutator
{
    public function __construct(
        private readonly ChatCurrentAuthority $authority,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectRecipientAuthority $recipients,
        private readonly ChatDirectMessageMutationStore $store,
        private readonly RuntimeSettings $settings,
    ) {}

    public function edit(Request $request, ChatScope $scope, string $conversationId, string $messageId, int $epoch, int $version, string $operationId, #[SensitiveParameter] string $body): ChatMessageMutationReceipt
    {
        return $this->mutate($request, $scope, $conversationId, $messageId, $epoch, $version, $operationId, $body);
    }

    public function delete(Request $request, ChatScope $scope, string $conversationId, string $messageId, int $epoch, int $version, string $operationId): ChatMessageMutationReceipt
    {
        return $this->mutate($request, $scope, $conversationId, $messageId, $epoch, $version, $operationId, null);
    }

    private function mutate(Request $request, ChatScope $scope, string $conversationId, string $messageId, int $epoch, int $version, string $operationId, #[SensitiveParameter] ?string $body): ChatMessageMutationReceipt
    {
        try {
            return DB::transaction(function () use ($request, $scope, $conversationId, $messageId, $epoch, $version, $operationId, $body): ChatMessageMutationReceipt {
                AccessMutationLock::acquire();
                $actor = $this->authority->requireSendLocked($request, $scope, ChatConversationKind::Direct);
                $conversation = $this->conversations->lock($actor, $conversationId);
                $this->windows->currentDirectLocked($actor, $conversation->id, $epoch);
                $policy = ChatMessageMutationPolicy::fromPolicy($this->settings->read(ChatSettings::class));
                if ($body !== null) {
                    $peer = $this->recipients->requireLocked($conversation);

                    $receipt = $this->store->editLocked($actor, $conversation->id, $messageId, $epoch, $peer->window->epoch, $version, $operationId, $body, $policy);
                    if (! $receipt->replayed) {
                        app(ChatRealtime::class)->afterCommit($actor, $conversation->id, $messageId, $epoch, $peer->window->epoch, $receipt->resultVersion, $receipt->resultState);
                    }

                    return $receipt;
                }

                // Deletion removes content, not recipient authority. Allow eligible author even
                // after peer loses admission, with exact own active epoch and configured flag.
                $receipt = $this->store->deleteLocked($actor, $conversation->id, $messageId, $epoch, $version, $operationId, $policy);
                if (! $receipt->replayed && Invalidation::enabled()) {
                    try {
                        // Optional invalidation cannot block an authorized deletion after recipient loss.
                        $peer = DB::transaction(fn () => $this->recipients->requireLocked($conversation));
                        app(ChatRealtime::class)->afterCommit($actor, $conversation->id, $messageId, $epoch, $peer->window->epoch, $receipt->resultVersion, $receipt->resultState);
                    } catch (Throwable) {
                        // Polling is authoritative if the optional signal is unavailable.
                    }
                }

                return $receipt;
            });
        } catch (ChatAdmissionDenied|ChatMessageWriteDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
    }
}
