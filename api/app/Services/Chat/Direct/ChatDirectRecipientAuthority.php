<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\User;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\Admission\ChatScopedPermissions;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatDirectConversationRow;
use Illuminate\Support\Facades\DB;
use LogicException;

/** Durable recipient eligibility, independent of online/session availability. No delivery or content projection. */
final class ChatDirectRecipientAuthority
{
    public function __construct(private readonly ChatScopedPermissions $permissions, private readonly ChatParticipantWindows $windows) {}

    /** Exact canonically scoped durable eligibility; does not grant a participant admission. */
    public function requireEligibleLocked(ChatParticipantIdentity $peer): void
    {
        $this->requireEligibleAccountLocked($peer);
    }

    /** Current exact eligible account for neutral delivery; no session or content projection. */
    public function requireEligibleAccountLocked(ChatParticipantIdentity $peer, bool $send = false): User
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat messaging requires a transaction.');
        }
        $scope = $peer->scope;
        if ($scope->mode === TeamsMode::SingleWorkspace) {
            $user = User::query()->useWritePdo()->lockForUpdate()->find($peer->id);
            if ($user === null || ! $this->permissions->application($user, $send ? ['chat.view', 'chat.send'] : ['chat.view'])) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }

            return $user;
        }
        if ($scope->teamId === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $membership = TeamWorkspaceAccess::activeMemberships()->where('membership.id', $peer->id)->where('membership.team_id', $scope->teamId)->first(['membership.user_id']);
        $user = $membership === null ? null : User::query()->useWritePdo()->lockForUpdate()->find($membership->user_id);
        if ($user === null || $this->permissions->membership($user, $scope->teamId, $send ? ['team.chat.view', 'team.chat.send'] : ['team.chat.view']) !== $peer->id) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return $user;
    }

    public function requireLocked(ChatDirectConversationRow $conversation): ChatParticipantWindowRecord
    {
        $peer = $conversation->peer;
        $this->requireEligibleLocked($peer);
        $scope = $peer->scope;
        $participant = DB::table('chat_conversation_participants')->useWritePdo()->where('conversation_id', $conversation->id);
        if ($scope->mode === TeamsMode::SingleWorkspace) {
            $participant->where('user_id', $peer->id);
        } else {
            $participant->where('team_id', $scope->teamId)->where('membership_id', $peer->id);
        }
        $row = $participant->whereNull('left_at')->lockForUpdate()->first(['epoch']);
        if ($row === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return $this->windows->currentDirectLocked($peer, $conversation->id, ChatAdmissionSnapshot::counter($row->epoch, false));
    }
}
