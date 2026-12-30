<?php

namespace App\Chat\Messaging;

use App\Access\AccessMutationLock;
use App\Chat\Admission\ChatAdmissionDenial;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatCurrentAuthority;
use App\Chat\Admission\ChatParticipantIdentity;
use App\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Inert internal creator. No route, notification or runtime feature registration. */
final class ChatDirectConversationCreator
{
    public function __construct(
        private readonly ChatCurrentAuthority $authority,
        private readonly ChatDirectRecipientAuthority $recipients,
        private readonly ChatDirectConversationCreateStore $store,
    ) {}

    public function create(Request $request, ChatScope $scope, string $peerIdentity): ChatDirectConversationReceipt
    {
        try {
            return DB::transaction(function () use ($request, $scope, $peerIdentity): ChatDirectConversationReceipt {
                AccessMutationLock::acquire();
                $actor = $this->authority->requireDirectCreateLocked($request, $scope);
                $peer = new ChatParticipantIdentity($actor->scope, $peerIdentity);
                if ($actor->id === $peer->id) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
                $this->recipients->requireEligibleLocked($peer);

                return $this->store->createLocked($actor, $peer);
            });
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
    }
}
