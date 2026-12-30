<?php

namespace App\Chat\Admission;

use App\Access\AccessMutationLock;
use App\Chat\ChatConversationKind;
use App\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Inert internal entry point. No route or container binding; no content read. */
final class ChatDirectAdmission
{
    public function __construct(private readonly ChatCurrentAuthority $authority, private readonly ChatParticipantWindows $windows) {}

    public function admit(Request $request, ChatScope $scope, string $conversationId): ChatParticipantWindowRecord
    {
        try {
            return DB::transaction(function () use ($request, $scope, $conversationId): ChatParticipantWindowRecord {
                AccessMutationLock::acquire();
                $actor = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);

                return $this->windows->admitDirectLocked($actor, $conversationId);
            });
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
    }
}
