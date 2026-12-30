<?php

namespace App\Chat\Messaging;

use App\Access\AppAdminInvariant;
use App\Access\PermissionCatalog;
use App\Auth\PortalSession;
use App\Chat\Admission\ChatAdmissionDenial;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatAdmissionSnapshot;
use App\Chat\Admission\ChatParticipantWindowRecord;
use App\Chat\Admission\ChatParticipantWindows;
use App\Chat\ChatDirectConversationRow;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Teams\TeamAccess;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Support\Facades\DB;
use LogicException;

/** Durable recipient eligibility, independent of online/session availability. No delivery or content projection. */
final class ChatDirectRecipientAuthority
{
    public function __construct(private readonly TeamAccess $teams, private readonly ChatParticipantWindows $windows) {}

    public function requireLocked(ChatDirectConversationRow $conversation): ChatParticipantWindowRecord
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat messaging requires a transaction.');
        }
        $peer = $conversation->peer;
        $scope = $peer->scope;
        if ($scope->mode === TeamsMode::SingleWorkspace) {
            if (! isset(PermissionCatalog::availableGlobal()['chat.view'])
                || ! AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, 'chat.view'])->where('users.id', $peer->id)->exists()) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $participant = DB::table('chat_participants')->useWritePdo()->where('conversation_id', $conversation->id)->where('user_id', $peer->id);
        } else {
            if ($scope->teamId === null || ! isset(PermissionCatalog::availableTeam()['team.chat.view'])) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $membership = TeamWorkspaceAccess::activeMemberships()->where('membership.id', $peer->id)->where('membership.team_id', $scope->teamId)->first(['membership.user_id']);
            $team = Team::query()->useWritePdo()->find($scope->teamId);
            $user = $membership === null ? null : User::query()->useWritePdo()->lockForUpdate()->find($membership->user_id);
            if ($team === null || ! $team->active || $user === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $own = $this->teams->scoped($user, $team);
            if (! $own['member'] || ! in_array('team.chat.view', $own['permissions'], true)) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $participant = DB::table('chat_participants')->useWritePdo()->where('conversation_id', $conversation->id)->where('team_id', $scope->teamId)->where('membership_id', $peer->id);
        }
        $row = $participant->whereNull('left_at')->lockForUpdate()->first(['epoch']);
        if ($row === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return $this->windows->currentDirectLocked($peer, $conversation->id, ChatAdmissionSnapshot::counter($row->epoch, false));
    }
}
