<?php

namespace App\Actions\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceEvent;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AdmissionAccess;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Services\Chat\Spaces\ChatSpaceAudit;
use App\Services\Chat\Spaces\ChatSpaceAuthority;
use App\Services\Chat\Spaces\DefaultTeamChannel;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Spaces\ChatSpaceWindow;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Internal, not routed. No content returned. Private groups require a current exact invitation. */
final class AdmitChatSpaceParticipant
{
    public function __construct(private readonly ChatSpaceAuthority $authority, private readonly ChatAdmissionSnapshotReader $snapshots) {}

    public function joinChannel(Request $request, ChatScope $scope, string $spaceId, int $expectedRoster, ?int $previousEpoch): ChatParticipantWindowRecord
    {
        return $this->admit($request, $scope, ChatSpaceKind::Channel, $spaceId, $expectedRoster, $previousEpoch, null, null);
    }

    public function acceptGroupInvitation(Request $request, ChatScope $scope, string $spaceId, int $expectedRoster, ?int $previousEpoch, string $inviteId, int $expectedInviteRevision, ChatSpaceKind $kind = ChatSpaceKind::PrivateGroup): ChatParticipantWindowRecord
    {
        return $this->admit($request, $scope, $kind, $spaceId, $expectedRoster, $previousEpoch, $inviteId, $expectedInviteRevision);
    }

    private function admit(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $expectedRoster, ?int $previousEpoch, ?string $inviteId, ?int $expectedInviteRevision): ChatParticipantWindowRecord
    {
        return DB::transaction(function () use ($request, $scope, $kind, $spaceId, $expectedRoster, $previousEpoch, $inviteId, $expectedInviteRevision): ChatParticipantWindowRecord {
            AccessMutationLock::acquire();
            $identity = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::View);
            if ($kind === ChatSpaceKind::Channel && $inviteId === null) {
                app(DefaultTeamChannel::class)->materializeLocked($identity, $spaceId, $expectedRoster, $previousEpoch);
                if (DefaultTeamChannel::find($scope, $spaceId) === null && ! DB::table('chat_spaces')->useWritePdo()->where('team_id', $scope->teamId)->where('id', $spaceId)->where('visibility', 'team')->exists()) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
            }
            $space = $this->spaceLocked($scope, $kind, $spaceId);
            if ($kind === ChatSpaceKind::Channel && $inviteId !== null && ! DB::table('chat_spaces')->useWritePdo()->where('id', $spaceId)->where('team_id', $scope->teamId)->where('visibility', 'private')->exists()) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $roster = ChatAdmissionSnapshot::counter($space->roster_version, false);
            $high = ChatAdmissionSnapshot::counter($space->last_sequence, true);
            if ($roster !== $expectedRoster || $roster >= ChatParticipantWindow::MAX_SEQUENCE) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
            }
            $current = $this->snapshots->currentLocked($identity);
            $participants = $this->identityQuery($identity, 'chat_space_participants', 'user_id', 'membership_id')->where('space_id', $spaceId);
            $before = (clone $participants)->lockForUpdate()->first();
            if ($before === null && $previousEpoch !== null || $before !== null && ChatAdmissionSnapshot::counter($before->epoch, false) !== $previousEpoch) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
            }
            $invite = null;
            if ($kind === ChatSpaceKind::PrivateGroup || $inviteId !== null) {
                if ($inviteId === null || ! Str::isUuid($inviteId) || $expectedInviteRevision === null) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
                $invite = $this->identityQuery($identity, 'chat_space_invitations', 'recipient_user_id', 'recipient_membership_id')
                    ->where('space_id', $spaceId)->where('id', $inviteId)->where('revision', $expectedInviteRevision)->where('state', 'pending')->where('expires_at', '>', now())->lockForUpdate()->first();
                if ($invite === null) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
                // Inviter must still hold current participant continuity and group management authority.
                $manager = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $spaceId)->where('id', $invite->inviter_participant_id)->where('epoch', $invite->inviter_epoch)->where('role', 'manager')->whereNull('left_at')->lockForUpdate()->first();
                if ($manager === null) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
                $inviter = new ChatParticipantIdentity($scope, (string) ($scope->mode === TeamsMode::TeamWorkspace ? $manager->membership_id : $manager->user_id));
                $this->authority->peerLocked($inviter, $kind, ChatSpaceCapability::Manage);
                ChatSpaceWindow::current($this->window($manager), ChatAdmissionSnapshot::fromRow($manager), $this->snapshots->currentLocked($inviter), false, (int) $invite->inviter_epoch, $high);
            }
            $active = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $spaceId)->whereNull('left_at')->count();
            // A stale unclosed row is already counted; re-admission cannot reserve an additional seat.
            if (($before === null || $before->left_at !== null) && $active >= $this->authority->participantLimitLocked($scope, $kind)) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
            }
            // Never silently demote or restore management after a generation loss.
            if ($before !== null && $before->role === 'manager') {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $window = $before === null ? ChatSpaceWindow::first($high) : ChatSpaceWindow::rejoin($this->window($before), ChatAdmissionSnapshot::fromRow($before), $current, $high, $before->left_at !== null);
            $id = $before === null ? (string) Str::uuid7() : (string) $before->id;
            $now = now();
            $values = [...$current->columns(), 'epoch' => $window->epoch, 'joined_after_sequence' => $window->joinedAfterSequence, 'last_read_sequence' => $window->lastReadSequence, 'role' => 'member', 'joined_at' => $now, 'left_at' => null, 'updated_at' => $now];
            if ($before === null) {
                $identityColumns = $scope->mode === TeamsMode::TeamWorkspace ? ['team_id' => $scope->teamId, 'membership_id' => $identity->id] : ['user_id' => $identity->id];
                DB::table('chat_space_participants')->insert([...$identityColumns, ...$values, 'space_id' => $spaceId, 'id' => $id, 'created_at' => $now]);
            } elseif ($participants->where('epoch', $previousEpoch)->update($values) !== 1) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
            }
            if ($invite !== null) {
                if ((int) $invite->revision >= ChatParticipantWindow::MAX_SEQUENCE || DB::table('chat_space_invitations')->where('id', $invite->id)->where('revision', $expectedInviteRevision)->where('state', 'pending')->update(['state' => 'accepted', 'revision' => (int) $invite->revision + 1, 'resolved_at' => $now, 'updated_at' => $now]) !== 1) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
                }
            }
            if ($this->scopedSpace($scope, $kind, $spaceId)->where('roster_version', $expectedRoster)->update(['roster_version' => $roster + 1, 'updated_at' => $now]) !== 1) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
            }
            ChatSpaceAudit::record($identity, $spaceId, $invite === null ? ChatSpaceEvent::Joined : ChatSpaceEvent::InviteAccepted, $roster + 1, $invite === null ? $id : (string) $invite->id);

            return new ChatParticipantWindowRecord($id, $window);
        });
    }

    /** A policy-only generation change never restores historical content or revoked authority. */
    public function readmitPolicy(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $expectedRoster, int $previousEpoch): ChatParticipantWindowRecord
    {
        $result = DB::transaction(function () use ($request, $scope, $kind, $spaceId, $expectedRoster, $previousEpoch): ChatParticipantWindowRecord {
            AccessMutationLock::acquire();
            if ($kind === ChatSpaceKind::Channel && DefaultTeamChannel::find($scope, $spaceId) !== null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied); // built-in channel uses ordinary member join
            }
            $actor = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::View);
            $space = $this->spaceLocked($scope, $kind, $spaceId);
            $roster = ChatAdmissionSnapshot::counter($space->roster_version, false);
            if ($roster !== $expectedRoster || $roster >= ChatParticipantWindow::MAX_SEQUENCE) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
            }
            $query = $this->identityQuery($actor, 'chat_space_participants', 'user_id', 'membership_id')->where('space_id', $spaceId);
            $row = (clone $query)->lockForUpdate()->first();
            if ($row === null || $row->left_at !== null || ChatAdmissionSnapshot::counter($row->epoch, false) !== $previousEpoch || ! in_array($row->role, ['member', 'manager'], true)) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $admitted = ChatAdmissionSnapshot::fromRow($row);
            $current = $this->snapshots->currentLocked($actor);
            if (! ChatSpaceWindow::canReadmitPolicy($admitted, $current)) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            if ($row->role === 'manager') {
                // Management is retained only for an identical current membership with explicit manage permission.
                $manager = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::Manage);
                if ($manager->id !== $actor->id) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }
            }
            app(AdmissionAccess::class)->freshProof($request);
            $window = ChatSpaceWindow::rejoin($this->window($row), $admitted, $current, ChatAdmissionSnapshot::counter($space->last_sequence, true), false);
            $now = now();
            if ($query->where('epoch', $previousEpoch)->whereNull('left_at')->update([...$current->columns(), 'epoch' => $window->epoch, 'joined_after_sequence' => $window->joinedAfterSequence, 'last_read_sequence' => $window->lastReadSequence, 'joined_at' => $now, 'updated_at' => $now]) !== 1
                || $this->scopedSpace($scope, $kind, $spaceId)->where('roster_version', $expectedRoster)->update(['roster_version' => $roster + 1, 'updated_at' => $now]) !== 1) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
            }
            ChatSpaceAudit::record($actor, $spaceId, ChatSpaceEvent::Joined, $roster + 1, (string) $row->id);

            return new ChatParticipantWindowRecord((string) $row->id, $window);
        });
        $request->session()->forget('auth.password_confirmed_at');

        return $result;
    }

    public function current(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $expectedEpoch, ChatSpaceCapability $capability = ChatSpaceCapability::View): ChatParticipantWindowRecord
    {
        return DB::transaction(function () use ($request, $scope, $kind, $spaceId, $expectedEpoch, $capability): ChatParticipantWindowRecord {
            AccessMutationLock::acquire();
            $actor = $this->authority->actorLocked($request, $scope, $kind, $capability);
            $space = $this->spaceLocked($scope, $kind, $spaceId);
            $participant = $this->identityQuery($actor, 'chat_space_participants', 'user_id', 'membership_id')->where('space_id', $spaceId)->lockForUpdate()->first();
            if ($participant === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $window = ChatSpaceWindow::current($this->window($participant), ChatAdmissionSnapshot::fromRow($participant), $this->snapshots->currentLocked($actor), $participant->left_at !== null, $expectedEpoch, ChatAdmissionSnapshot::counter($space->last_sequence, true));

            return new ChatParticipantWindowRecord((string) $participant->id, $window);
        });
    }

    /** Voluntary member departure only; manager transfer and forced-revocation hooks are separate release gates. */
    public function leave(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $expectedRoster, int $expectedEpoch): void
    {
        DB::transaction(function () use ($request, $scope, $kind, $spaceId, $expectedRoster, $expectedEpoch): void {
            AccessMutationLock::acquire();
            $actor = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::View);
            $space = $this->spaceLocked($scope, $kind, $spaceId);
            $roster = ChatAdmissionSnapshot::counter($space->roster_version, false);
            $query = $this->identityQuery($actor, 'chat_space_participants', 'user_id', 'membership_id')->where('space_id', $spaceId);
            $row = (clone $query)->lockForUpdate()->first();
            if ($row === null || $row->role !== 'member' || $row->left_at !== null || $expectedRoster !== $roster || $roster >= ChatParticipantWindow::MAX_SEQUENCE || ChatAdmissionSnapshot::counter($row->epoch, false) !== $expectedEpoch) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            if ($query->where('epoch', $expectedEpoch)->whereNull('left_at')->update(['left_at' => now(), 'updated_at' => now()]) !== 1
                || $this->scopedSpace($scope, $kind, $spaceId)->where('roster_version', $expectedRoster)->update(['roster_version' => $roster + 1, 'updated_at' => now()]) !== 1) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
            }
            ChatSpaceAudit::record($actor, $spaceId, ChatSpaceEvent::Left, $roster + 1, (string) $row->id);
        });
    }

    private function scopedSpace(ChatScope $scope, ChatSpaceKind $kind, string $spaceId): Builder
    {
        if (! Str::isUuid($spaceId)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $query = DB::table('chat_spaces')->useWritePdo()->where('id', $spaceId)->where('kind', $kind->value)->whereNull('archived_at');

        return $scope->mode === TeamsMode::TeamWorkspace ? $query->where('team_id', $scope->teamId) : $query;
    }

    private function spaceLocked(ChatScope $scope, ChatSpaceKind $kind, string $spaceId): stdClass
    {
        $space = $this->scopedSpace($scope, $kind, $spaceId)->lockForUpdate()->first();
        if ($space === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return $space;
    }

    private function identityQuery(ChatParticipantIdentity $identity, string $table, string $userColumn, string $membershipColumn): Builder
    {
        $query = DB::table($table)->useWritePdo();

        return $identity->scope->mode === TeamsMode::TeamWorkspace ? $query->where('team_id', $identity->scope->teamId)->where($membershipColumn, $identity->id) : $query->where($userColumn, $identity->id);
    }

    private function window(stdClass $row): ChatParticipantWindow
    {
        return new ChatParticipantWindow(ChatAdmissionSnapshot::counter($row->epoch, false), ChatAdmissionSnapshot::counter($row->joined_after_sequence, true), ChatAdmissionSnapshot::counter($row->last_read_sequence, true));
    }
}
