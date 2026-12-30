<?php

namespace App\Chat\Messaging;

use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatCurrentAuthority;
use App\Chat\Admission\ChatParticipantIdentity;
use App\Chat\Admission\ChatParticipantWindows;
use App\Chat\ChatConversationKind;
use App\Chat\ChatDirectConversationQuery;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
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
