<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatConversationKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Messaging\ChatHistoryAuthorActions;
use App\Support\Chat\Messaging\ChatMessageMutationPolicy;
use Illuminate\Http\Request;
use Throwable;

/** Once-per-page action hints from the same current authority and domain policy as mutation. */
final class ChatHistoryActionScope
{
    public function __construct(
        private readonly ChatCurrentAuthority $authority,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatParticipantWindows $windows,
        private readonly ChatDirectRecipientAuthority $recipients,
        private readonly RuntimeSettings $settings,
    ) {}

    public function currentLocked(Request $request, ChatParticipantIdentity $viewer, string $conversationId, int $epoch): ChatHistoryAuthorActions
    {
        try {
            $actor = $this->authority->requireSendLocked($request, $viewer->scope, ChatConversationKind::Direct);
            if ($actor->id !== $viewer->id || ! $actor->scope->equals($viewer->scope)) {
                return ChatHistoryAuthorActions::none();
            }
            $conversation = $this->conversations->lock($actor, $conversationId);
            $this->windows->currentDirectLocked($actor, $conversation->id, $epoch);
            $policy = ChatMessageMutationPolicy::fromPolicy($this->settings->read(ChatSettings::class));
            $edit = false;
            if ($policy->editMinutes > 0) {
                try {
                    $this->recipients->requireLocked($conversation);
                    $edit = true;
                } catch (ChatAdmissionDenied) {
                    // Peer lost eligibility; the author may still remove rather than edit content.
                }
            }

            return new ChatHistoryAuthorActions($edit, $policy->authorDeleteEnabled, $policy->editMinutes, now()->timestamp);
        } catch (Throwable) {
            // Read authority is independent of action hints. Never show a false capability.
            return ChatHistoryAuthorActions::none();
        }
    }
}
