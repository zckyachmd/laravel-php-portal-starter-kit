<?php

namespace App\Actions\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceEvent;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Services\Chat\Spaces\ChatSpaceAudit;
use App\Services\Chat\Spaces\ChatSpaceAuthority;
use App\Services\Chat\Spaces\ChatSpaceName;
use App\Services\Chat\Spaces\DefaultTeamChannel;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Spaces\ChatSpaceWindow;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use SensitiveParameter;
use stdClass;

/** Internal lifecycle actions only; no route, delivery, read bypass or implicit role grant. */
final class ManageChatSpace
{
    public function __construct(private readonly ChatSpaceAuthority $authority, private readonly ChatAdmissionSnapshotReader $snapshots, private readonly ChatSpaceName $names) {}

    /** @return array{id:string,roster_version:int,participant_id:string} */
    public function create(Request $request, ChatScope $scope, ChatSpaceKind $kind, #[SensitiveParameter] string $name, int $policyVersion, string $visibility = 'team'): array
    {
        return DB::transaction(function () use ($request, $scope, $kind, $name, $policyVersion, $visibility): array {
            AccessMutationLock::acquire();
            $this->authority->requirePolicyVersionLocked($scope, $kind, $policyVersion);
            $actor = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::Create);
            $manager = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::Manage);
            if ($actor->id !== $manager->id) {
                $this->deny();
            }
            if (! in_array($visibility, ['team', 'private'], true)) {
                $this->deny();
            }
            $scopeFields = $scope->mode === TeamsMode::TeamWorkspace ? ['team_id' => $scope->teamId] : [];
            $creatorField = $scope->mode === TeamsMode::TeamWorkspace ? 'created_by_membership_id' : 'created_by_user_id';
            $identityField = $scope->mode === TeamsMode::TeamWorkspace ? 'membership_id' : 'user_id';
            $query = DB::table('chat_spaces')->useWritePdo()->where('kind', $kind->value)->whereNull('archived_at');
            if ($scope->mode === TeamsMode::TeamWorkspace) {
                $query->where('team_id', $scope->teamId);
            }
            if ($kind === ChatSpaceKind::PrivateGroup) {
                $query->where($creatorField, $actor->id);
            }
            if ($scope->mode === TeamsMode::TeamWorkspace && $kind === ChatSpaceKind::Channel) {
                $query->whereNotIn('id', DB::table('chat_default_channels')->select('channel_id'));
            }
            if ($query->count() >= $this->authority->creationLimitLocked($scope, $kind)) {
                $this->deny();
            }
            $id = (string) Str::uuid7();
            $participant = (string) Str::uuid7();
            $now = now();
            $metadata = $this->names->encryptedLocked($scope, $kind, $id, $name);
            $snapshot = $this->snapshots->currentLocked($actor);
            $classification = $scope->mode === TeamsMode::TeamWorkspace ? ['visibility' => $kind === ChatSpaceKind::PrivateGroup ? 'private' : $visibility] : [];
            DB::table('chat_spaces')->insert([...$scopeFields, $creatorField => $actor->id, ...$metadata, ...$classification, 'id' => $id, 'kind' => $kind->value, 'roster_version' => 1, 'last_sequence' => 0, 'created_at' => $now, 'updated_at' => $now]);
            DB::table('chat_space_participants')->insert([...$scopeFields, $identityField => $actor->id, ...$snapshot->columns(), 'id' => $participant, 'space_id' => $id, 'role' => 'manager', 'epoch' => 1, 'joined_after_sequence' => 0, 'last_read_sequence' => 0, 'joined_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
            ChatSpaceAudit::record($actor, $id, ChatSpaceEvent::Created, 1);

            return ['id' => $id, 'roster_version' => 1, 'participant_id' => $participant];
        });
    }

    public function rename(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $rosterVersion, int $managerEpoch, #[SensitiveParameter] string $name): int
    {
        return DB::transaction(function () use ($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch, $name): int {
            AccessMutationLock::acquire();
            [$actor] = $this->managerLocked($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch);

            return $this->advance($actor, $kind, $spaceId, $rosterVersion, ChatSpaceEvent::Renamed, null, $this->names->encryptedLocked($scope, $kind, $spaceId, $name));
        });
    }

    /** @return array{id:string,revision:int,roster_version:int} */
    public function invite(Request $request, ChatScope $scope, string $spaceId, int $rosterVersion, int $managerEpoch, string $recipientIdentity, ?int $previousInviteRevision, ChatSpaceKind $kind = ChatSpaceKind::PrivateGroup): array
    {
        return DB::transaction(function () use ($request, $scope, $spaceId, $rosterVersion, $managerEpoch, $recipientIdentity, $previousInviteRevision, $kind): array {
            AccessMutationLock::acquire();
            [$actor, $manager] = $this->managerLocked($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch);
            $this->requireInvitationSpace($scope, $kind, $spaceId);
            $recipient = new ChatParticipantIdentity($scope, $recipientIdentity);
            if ($recipient->id === $actor->id) {
                $this->deny();
            }
            $this->authority->peerLocked($recipient, $kind, ChatSpaceCapability::View);
            $participant = $this->identity('chat_space_participants', $recipient, 'user_id', 'membership_id')->where('space_id', $spaceId)->whereNull('left_at')->lockForUpdate()->first();
            if ($participant !== null) {
                $this->deny(); // no implicit stale-epoch reopening; forced loss closure precedes reinvite
            }
            $inviteQuery = $this->identity('chat_space_invitations', $recipient, 'recipient_user_id', 'recipient_membership_id')->where('space_id', $spaceId);
            $before = (clone $inviteQuery)->lockForUpdate()->first();
            if (($before === null && $previousInviteRevision !== null) || ($before !== null && (ChatAdmissionSnapshot::counter($before->revision, false) !== $previousInviteRevision || ($before->state === 'pending' && now()->lt($before->expires_at))))) {
                $this->deny();
            }
            $reserved = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $spaceId)->whereNull('left_at')->count()
                + DB::table('chat_space_invitations')->useWritePdo()->where('space_id', $spaceId)->where('state', 'pending')->where('expires_at', '>', now())->count();
            if ($reserved >= $this->authority->participantLimitLocked($scope, $kind)) {
                $this->deny();
            }
            $id = $before === null ? (string) Str::uuid7() : (string) $before->id;
            $revision = $before === null ? 1 : $this->increment((int) $before->revision);
            $now = now();
            $values = ['state' => 'pending', 'inviter_participant_id' => $manager->id, 'inviter_epoch' => $managerEpoch, 'revision' => $revision, 'expires_at' => $now->copy()->addDays($this->authority->invitationDaysLocked($scope, $kind)), 'resolved_at' => null, 'updated_at' => $now];
            if ($before === null) {
                $identity = $scope->mode === TeamsMode::TeamWorkspace ? ['team_id' => $scope->teamId, 'recipient_membership_id' => $recipient->id] : ['recipient_user_id' => $recipient->id];
                DB::table('chat_space_invitations')->insert([...$identity, ...$values, 'id' => $id, 'space_id' => $spaceId, 'created_at' => $now]);
            } elseif ($inviteQuery->where('revision', $previousInviteRevision)->update($values) !== 1) {
                $this->deny();
            }
            $next = $this->advance($actor, $kind, $spaceId, $rosterVersion, ChatSpaceEvent::InviteIssued, $id);

            return ['id' => $id, 'revision' => $revision, 'roster_version' => $next];
        });
    }

    public function decline(Request $request, ChatScope $scope, string $spaceId, int $rosterVersion, string $inviteId, int $inviteRevision, ChatSpaceKind $kind = ChatSpaceKind::PrivateGroup): int
    {
        return DB::transaction(function () use ($request, $scope, $spaceId, $rosterVersion, $inviteId, $inviteRevision, $kind): int {
            AccessMutationLock::acquire();
            $actor = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::View);
            $this->spaceLocked($scope, $kind, $spaceId, $rosterVersion);
            $this->requireInvitationSpace($scope, $kind, $spaceId);
            $query = $this->identity('chat_space_invitations', $actor, 'recipient_user_id', 'recipient_membership_id')->where('space_id', $spaceId);
            $this->resolveInvitation($query, $inviteId, $inviteRevision, 'declined');

            return $this->advance($actor, $kind, $spaceId, $rosterVersion, ChatSpaceEvent::InviteDeclined, $inviteId);
        });
    }

    public function revoke(Request $request, ChatScope $scope, string $spaceId, int $rosterVersion, int $managerEpoch, string $inviteId, int $inviteRevision, ChatSpaceKind $kind = ChatSpaceKind::PrivateGroup): int
    {
        return DB::transaction(function () use ($request, $scope, $spaceId, $rosterVersion, $managerEpoch, $inviteId, $inviteRevision, $kind): int {
            AccessMutationLock::acquire();
            [$actor] = $this->managerLocked($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch);
            $this->requireInvitationSpace($scope, $kind, $spaceId);
            $this->resolveInvitation(DB::table('chat_space_invitations')->useWritePdo()->where('space_id', $spaceId), $inviteId, $inviteRevision, 'revoked');

            return $this->advance($actor, $kind, $spaceId, $rosterVersion, ChatSpaceEvent::InviteRevoked, $inviteId);
        });
    }

    public function transfer(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $rosterVersion, int $managerEpoch, string $targetParticipant, int $targetEpoch): int
    {
        return DB::transaction(function () use ($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch, $targetParticipant, $targetEpoch): int {
            AccessMutationLock::acquire();
            [$actor, $manager, $space] = $this->managerLocked($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch);
            $target = $this->targetLocked($scope, $kind, $space, $targetParticipant, $targetEpoch, ChatSpaceCapability::Manage);
            if ($target->id === $manager->id || $target->role !== 'member') {
                $this->deny();
            }
            $this->changeRole($spaceId, (string) $target->id, $targetEpoch, 'member', 'manager');
            $this->changeRole($spaceId, (string) $manager->id, $managerEpoch, 'manager', 'member');

            return $this->advance($actor, $kind, $spaceId, $rosterVersion, ChatSpaceEvent::ManagerTransferred, $targetParticipant);
        });
    }

    public function removeMember(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $rosterVersion, int $managerEpoch, string $targetParticipant, int $targetEpoch): int
    {
        return DB::transaction(function () use ($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch, $targetParticipant, $targetEpoch): int {
            AccessMutationLock::acquire();
            [$actor, $manager] = $this->managerLocked($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch);
            if (! Str::isUuid($targetParticipant) || $targetParticipant === (string) $manager->id) {
                $this->deny();
            }
            // Safety: managers may close stale member windows without granting them access.
            $query = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $spaceId)->where('id', $targetParticipant)->where('epoch', $targetEpoch)->where('role', 'member')->whereNull('left_at');
            if ($query->lockForUpdate()->first() === null || $query->update(['left_at' => now(), 'updated_at' => now()]) !== 1) {
                $this->deny();
            }

            return $this->advance($actor, $kind, $spaceId, $rosterVersion, ChatSpaceEvent::MemberRemoved, $targetParticipant);
        });
    }

    public function archive(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $rosterVersion, int $managerEpoch): int
    {
        return DB::transaction(function () use ($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch): int {
            AccessMutationLock::acquire();
            [$actor] = $this->managerLocked($request, $scope, $kind, $spaceId, $rosterVersion, $managerEpoch);

            // Archived space never reopens. Pending invitations become non-actionable via parent state.
            return $this->advance($actor, $kind, $spaceId, $rosterVersion, ChatSpaceEvent::Archived, null, ['archived_at' => now()]);
        });
    }

    /** @return array{ChatParticipantIdentity,stdClass,stdClass} */
    private function managerLocked(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $rosterVersion, int $epoch): array
    {
        if ($kind === ChatSpaceKind::Channel && DefaultTeamChannel::find($scope, $spaceId) !== null) {
            $this->deny();
        }
        $actor = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::Manage);
        $space = $this->spaceLocked($scope, $kind, $spaceId, $rosterVersion);
        $manager = $this->identity('chat_space_participants', $actor, 'user_id', 'membership_id')->where('space_id', $spaceId)->where('role', 'manager')->whereNull('left_at')->lockForUpdate()->first();
        if ($manager === null) {
            $this->deny();
        }
        $this->continuous($actor, $manager, $space, $epoch);

        return [$actor, $manager, $space];
    }

    private function requireInvitationSpace(ChatScope $scope, ChatSpaceKind $kind, string $spaceId): void
    {
        if ($kind === ChatSpaceKind::Channel && ! DB::table('chat_spaces')->useWritePdo()->where('id', $spaceId)->where('team_id', $scope->teamId)->where('visibility', 'private')->exists()) {
            $this->deny();
        }
    }

    private function targetLocked(ChatScope $scope, ChatSpaceKind $kind, stdClass $space, string $id, int $epoch, ChatSpaceCapability $capability): stdClass
    {
        if (! Str::isUuid($id)) {
            $this->deny();
        }
        $row = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $space->id)->where('id', $id)->whereNull('left_at')->lockForUpdate()->first();
        if ($row === null) {
            $this->deny();
        }
        $identity = new ChatParticipantIdentity($scope, (string) ($scope->mode === TeamsMode::TeamWorkspace ? $row->membership_id : $row->user_id));
        $this->authority->peerLocked($identity, $kind, $capability);
        $this->continuous($identity, $row, $space, $epoch);

        return $row;
    }

    private function continuous(ChatParticipantIdentity $identity, stdClass $row, stdClass $space, int $expectedEpoch): void
    {
        $window = new ChatParticipantWindow(ChatAdmissionSnapshot::counter($row->epoch, false), ChatAdmissionSnapshot::counter($row->joined_after_sequence, true), ChatAdmissionSnapshot::counter($row->last_read_sequence, true));
        ChatSpaceWindow::current($window, ChatAdmissionSnapshot::fromRow($row), $this->snapshots->currentLocked($identity), $row->left_at !== null, $expectedEpoch, ChatAdmissionSnapshot::counter($space->last_sequence, true));
    }

    private function changeRole(string $spaceId, string $participant, int $epoch, string $before, string $after): void
    {
        if (DB::table('chat_space_participants')->where('space_id', $spaceId)->where('id', $participant)->where('epoch', $epoch)->where('role', $before)->whereNull('left_at')->update(['role' => $after, 'updated_at' => now()]) !== 1) {
            $this->deny();
        }
    }

    private function resolveInvitation(Builder $query, string $id, int $revision, string $state): void
    {
        if (! Str::isUuid($id)) {
            $this->deny();
        }
        $query->where('id', $id)->where('revision', $revision)->where('state', 'pending')->where('expires_at', '>', now());
        if ($query->lockForUpdate()->first() === null || $query->update(['state' => $state, 'revision' => $this->increment($revision), 'resolved_at' => now(), 'updated_at' => now()]) !== 1) {
            $this->deny();
        }
    }

    private function identity(string $table, ChatParticipantIdentity $identity, string $userColumn, string $membershipColumn): Builder
    {
        $query = DB::table($table)->useWritePdo();

        return $identity->scope->mode === TeamsMode::TeamWorkspace ? $query->where('team_id', $identity->scope->teamId)->where($membershipColumn, $identity->id) : $query->where($userColumn, $identity->id);
    }

    private function space(ChatScope $scope, ChatSpaceKind $kind, string $spaceId): Builder
    {
        if (! Str::isUuid($spaceId)) {
            $this->deny();
        }
        $query = DB::table('chat_spaces')->useWritePdo()->where('id', $spaceId)->where('kind', $kind->value)->whereNull('archived_at');

        return $scope->mode === TeamsMode::TeamWorkspace ? $query->where('team_id', $scope->teamId) : $query;
    }

    private function spaceLocked(ChatScope $scope, ChatSpaceKind $kind, string $spaceId, int $version): stdClass
    {
        $row = $this->space($scope, $kind, $spaceId)->where('roster_version', $version)->lockForUpdate()->first();
        if ($row === null) {
            $this->deny();
        }

        return $row;
    }

    /** @param array<string,mixed> $values */
    private function advance(ChatParticipantIdentity $actor, ChatSpaceKind $kind, string $spaceId, int $version, ChatSpaceEvent $event, ?string $target = null, array $values = []): int
    {
        $next = $this->increment($version);
        if ($this->space($actor->scope, $kind, $spaceId)->where('roster_version', $version)->update([...$values, 'roster_version' => $next, 'updated_at' => now()]) !== 1) {
            $this->deny();
        }
        ChatSpaceAudit::record($actor, $spaceId, $event, $next, $target);

        return $next;
    }

    private function increment(int $version): int
    {
        if ($version < 1 || $version >= ChatParticipantWindow::MAX_SEQUENCE) {
            $this->deny();
        }

        return $version + 1;
    }

    private function deny(): never
    {
        throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
    }
}
