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
use App\Services\Notifications\AccountNoticeRecorder;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Messaging\ChatMessageLimits;
use App\Support\Chat\Messaging\ChatMessageReceipt;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use SensitiveParameter;
use Throwable;

/** Inert internal create-only service. A protected key provider is deliberately not bound. */
final class ChatDirectMessageWriter
{
    public function __construct(
        private readonly ChatCurrentAuthority $authority,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectRecipientAuthority $recipients,
        private readonly ChatDirectMessageCreateStore $store,
        private readonly RuntimeSettings $settings,
    ) {}

    public function send(Request $request, ChatScope $scope, string $conversationId, int $expectedAuthorEpoch, string $operationId, #[SensitiveParameter] string $body): ChatMessageReceipt
    {
        try {
            return DB::transaction(function () use ($request, $scope, $conversationId, $expectedAuthorEpoch, $operationId, $body): ChatMessageReceipt {
                AccessMutationLock::acquire();
                $author = $this->authority->requireSendLocked($request, $scope, ChatConversationKind::Direct);
                $conversation = $this->conversations->lock($author, $conversationId);
                $this->windows->currentDirectLocked($author, $conversation->id, $expectedAuthorEpoch);
                $peer = $this->recipients->requireLocked($conversation);
                $limits = ChatMessageLimits::fromPolicy($this->settings->read(ChatSettings::class));

                $receipt = $this->store->createLocked($author, $conversation->id, $expectedAuthorEpoch, $peer->window->epoch, $operationId, $body, $limits);
                if (! $receipt->replayed) {
                    $account = $this->recipients->requireEligibleAccountLocked($conversation->peer);
                    app(AccountNoticeRecorder::class)->recordChatMessage($account, $author, $conversation->id, $receipt->messageId, $expectedAuthorEpoch, $peer->window->epoch);
                    app(ChatRealtime::class)->afterCommit($author, $conversation->id, $receipt->messageId, $expectedAuthorEpoch, $peer->window->epoch, 1, 'active');
                }

                return $receipt;
            });
        } catch (ChatAdmissionDenied|ChatMessageWriteDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            // Do not expose DB/crypto errors with context, plaintext, or ciphertext.
            throw new ChatMessageWriteDenied(ChatMessageWriteDenial::Unavailable);
        }
    }
}
