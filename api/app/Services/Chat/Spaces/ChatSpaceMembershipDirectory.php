<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Spaces\ChatSpaceWindow;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Only current own space scope may list members or invite candidates; incoming is exact-recipient only. */
final class ChatSpaceMembershipDirectory
{
    public function __construct(private readonly ChatSpaceAuthority $authority, private readonly ChatSpaceMessageAccess $access, private readonly ChatSpaceName $names, private readonly ChatAdmissionSnapshotReader $snapshots, private readonly ChatSpaceDeliveryAuthority $delivery) {}

    public function members(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $space, int $epoch): array
    {
        return DB::transaction(function () use ($request, $scope, $kind, $space, $epoch): array {
            AccessMutationLock::acquire();
            [$actor, $row, $own] = $this->access->locked($request, $scope, $kind, $space, $epoch, ChatSpaceCapability::View);
            $manager = false;
            if (DefaultTeamChannel::find($scope, $space) === null && DB::table('chat_space_participants')->useWritePdo()->where('space_id', $space)->where('id', $own->participantId)->where('role', 'manager')->exists()) {
                try {
                    $manager = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::Manage)->id === $actor->id;
                } catch (ChatAdmissionDenied) {
                    // View permission does not imply management.
                }
            }
            $eligible = $this->eligible($scope, $kind)->select(['membership.id as exact_membership', 'users.name']);
            $members = DB::table('chat_space_participants as participant')->useWritePdo()->joinSub($eligible, 'eligible', fn ($join) => $join->on('eligible.exact_membership', '=', 'participant.membership_id'))->where('participant.team_id', $scope->teamId)->where('participant.space_id', $space)->whereNull('participant.left_at')->orderBy('participant.id')->limit(250)->get(['participant.*', 'eligible.name']);

            return ['data' => $members->map(function ($member) use ($actor, $row, $scope, $kind, $manager): array {
                $own = $member->membership_id === $actor->id;
                $canRemove = $manager && ! $own && $member->role === 'member';
                $canTransfer = false;
                if ($canRemove) {
                    try {
                        $this->delivery->currentLocked($scope, $kind, $row, $member, (int) $member->epoch, ChatSpaceCapability::Manage);
                        $canTransfer = true;
                    } catch (ChatAdmissionDenied) {
                        // A current and explicitly eligible target is required to transfer management.
                    }
                }

                return ['id' => $member->id, 'identity' => $member->membership_id, 'name' => $this->label($member->name), 'role' => $member->role, 'epoch' => (int) $member->epoch, 'own' => $own, 'can_transfer_to' => $canTransfer, 'can_remove' => $canRemove];
            })->all(), 'roster_version' => (int) $row->roster_version];
        });
    }

    public function recipients(Request $request, ChatScope $scope, string $space, int $epoch, string $search, int $page, ChatSpaceKind $kind = ChatSpaceKind::PrivateGroup): array
    {
        return DB::transaction(function () use ($request, $scope, $space, $epoch, $search, $page, $kind): array {
            AccessMutationLock::acquire();
            [$actor, $row, $member] = $this->access->locked($request, $scope, $kind, $space, $epoch, ChatSpaceCapability::Manage);
            if (! DB::table('chat_space_participants')->useWritePdo()->where('space_id', $space)->where('id', $member->participantId)->where('role', 'manager')->exists()) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            if ($kind === ChatSpaceKind::Channel && ! DB::table('chat_spaces')->useWritePdo()->where('id', $space)->where('team_id', $scope->teamId)->where('visibility', 'private')->exists()) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $query = $this->eligible($scope, $kind)->where('membership.id', '<>', $actor->id)
                ->leftJoin('chat_space_invitations as invite', function ($join) use ($space): void {
                    $join->on('invite.recipient_membership_id', '=', 'membership.id')->on('invite.team_id', '=', 'membership.team_id')->where('invite.space_id', $space);
                })->whereNotExists(fn ($joined) => $joined->selectRaw('1')->from('chat_space_participants as participant')->where('participant.space_id', $space)->whereColumn('participant.membership_id', 'membership.id')->whereNull('participant.left_at'));
            if ($search !== '') {
                $literal = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search));
                $query->whereRaw("LOWER(users.name) LIKE ? ESCAPE '!'", ['%'.$literal.'%']);
            }
            $rows = $query->orderByRaw('LOWER(users.name)')->orderBy('membership.id')->offset(($page - 1) * 25)->limit(26)->get(['membership.id as identity', 'users.name', 'invite.id as invite_id', 'invite.revision as invite_revision', 'invite.state', 'invite.expires_at']);

            return ['data' => $rows->take(25)->map(fn ($entry) => ['identity' => $entry->identity, 'name' => $this->label($entry->name), 'invite_id' => $entry->invite_id, 'invite_revision' => $entry->invite_revision === null ? null : (int) $entry->invite_revision, 'pending' => $entry->state === 'pending' && now()->lt($entry->expires_at)])->values()->all(), 'has_more' => $rows->count() > 25, 'roster_version' => (int) $row->roster_version];
        });
    }

    public function incoming(Request $request, ChatScope $scope, ChatSpaceKind $kind = ChatSpaceKind::PrivateGroup): array
    {
        return DB::transaction(function () use ($request, $scope, $kind): array {
            AccessMutationLock::acquire();
            $actor = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::View);
            $rows = DB::table('chat_space_invitations as invite')->useWritePdo()->join('chat_spaces as space', function ($join): void {
                $join->on('space.id', '=', 'invite.space_id')->on('space.team_id', '=', 'invite.team_id');
            })->where('invite.team_id', $scope->teamId)->where('invite.recipient_membership_id', $actor->id)->where('invite.state', 'pending')->where('invite.expires_at', '>', now())->where('space.kind', $kind->value)->when($kind === ChatSpaceKind::Channel, fn ($query) => $query->where('space.visibility', 'private'))->whereNull('space.archived_at')->orderBy('invite.expires_at')->limit(50)->get(['invite.*', 'space.roster_version', 'space.last_sequence', 'space.encrypted_name', 'space.name_key_version']);
            $items = [];
            foreach ($rows as $invite) {
                $sender = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $invite->space_id)->where('team_id', $scope->teamId)->where('id', $invite->inviter_participant_id)->where('role', 'manager')->where('epoch', $invite->inviter_epoch)->whereNull('left_at')->first();
                if ($sender === null) {
                    continue;
                }
                try {
                    $inviter = new ChatParticipantIdentity($scope, $sender->membership_id);
                    $this->authority->peerLocked($inviter, $kind, ChatSpaceCapability::Manage);
                    $window = new ChatParticipantWindow(ChatAdmissionSnapshot::counter($sender->epoch, false), ChatAdmissionSnapshot::counter($sender->joined_after_sequence, true), ChatAdmissionSnapshot::counter($sender->last_read_sequence, true));
                    ChatSpaceWindow::current($window, ChatAdmissionSnapshot::fromRow($sender), $this->snapshots->currentLocked($inviter), false, (int) $invite->inviter_epoch, (int) $invite->last_sequence);
                } catch (ChatAdmissionDenied) {
                    continue;
                }
                $before = DB::table('chat_space_participants')->useWritePdo()->where('team_id', $scope->teamId)->where('space_id', $invite->space_id)->where('membership_id', $actor->id)->first();
                if ($before !== null && $before->left_at === null) {
                    continue;
                }
                $items[] = ['id' => $invite->id, 'kind' => $kind->value, 'space_id' => $invite->space_id, 'name' => $this->names->displayLocked($scope, $kind, $invite->space_id, $invite->encrypted_name, $invite->name_key_version), 'roster_version' => (int) $invite->roster_version, 'revision' => (int) $invite->revision, 'previous_epoch' => $before === null ? null : (int) $before->epoch, 'expires_at' => Carbon::parse($invite->expires_at)->utc()->toIso8601String()];
            }

            return ['data' => $items];
        });
    }

    private function eligible(ChatScope $scope, ChatSpaceKind $kind): Builder
    {
        $query = TeamWorkspaceAccess::activeMemberships()->join('users', 'users.id', '=', 'membership.user_id')->where('membership.team_id', $scope->teamId);
        foreach (ChatSpacePermissionCatalog::required($scope->mode, $kind, ChatSpaceCapability::View) as $permission) {
            $query->whereExists(function (Builder $grant) use ($permission): void {
                $grant->selectRaw('1')->from('team_role_assignments as assignment')->join('team_roles as role', fn ($join) => $join->on('role.team_id', '=', 'assignment.team_id')->on('role.id', '=', 'assignment.team_role_id'))->join('team_role_permissions as permission', fn ($join) => $join->on('permission.team_id', '=', 'role.team_id')->on('permission.team_role_id', '=', 'role.id'))->whereColumn('assignment.membership_id', 'membership.id')->whereColumn('assignment.team_id', 'membership.team_id')->where('role.active', true)->where('permission.permission_key', $permission);
            });
        }

        return $query;
    }

    private function label(string $name): string
    {
        return mb_substr(trim(preg_replace('/[\p{Cc}]/u', '', $name) ?? ''), 0, 120);
    }
}
