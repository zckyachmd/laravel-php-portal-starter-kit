<?php

namespace App\Services\Chat\Admission;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatConversationKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Access\AccessMutationLock;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatScope;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Inert internal entry point. No route or container binding; no content read. */
final class ChatDirectAdmission
{
    public function __construct(private readonly ChatCurrentAuthority $authority, private readonly ChatParticipantWindows $windows) {}

    public function admit(Request $request, ChatScope $scope, string $conversationId): ChatParticipantWindowRecord
    {
        return $this->resolve($request, $scope, fn (ChatParticipantIdentity $actor): ChatParticipantWindowRecord => $this->windows->admitDirectLocked($actor, $conversationId));
    }

    public function current(Request $request, ChatScope $scope, string $conversationId, int $expectedEpoch): ChatParticipantWindowRecord
    {
        return $this->resolve($request, $scope, fn (ChatParticipantIdentity $actor): ChatParticipantWindowRecord => $this->windows->currentDirectLocked($actor, $conversationId, $expectedEpoch));
    }

    /** Future explicitly confirmed readmission command only; never invoked from a GET/read. */
    public function readmit(Request $request, ChatScope $scope, string $conversationId, int $expectedEpoch): ChatParticipantWindowRecord
    {
        return $this->resolve($request, $scope, fn (ChatParticipantIdentity $actor): ChatParticipantWindowRecord => $this->windows->readmitDirectLocked($actor, $conversationId, $expectedEpoch));
    }

    /** @param Closure(ChatParticipantIdentity): ChatParticipantWindowRecord $operation */
    private function resolve(Request $request, ChatScope $scope, Closure $operation): ChatParticipantWindowRecord
    {
        try {
            return DB::transaction(function () use ($request, $scope, $operation): ChatParticipantWindowRecord {
                AccessMutationLock::acquire();
                $actor = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);

                return $operation($actor);
            });
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
    }
}
