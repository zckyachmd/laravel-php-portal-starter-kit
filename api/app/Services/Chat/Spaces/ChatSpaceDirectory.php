<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Services\Chat\ChatRecentState;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Spaces\ChatSpaceWindow;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Bounded team-scoped metadata, never the member roster or content of another participant. */
final class ChatSpaceDirectory
{
    public function __construct(private readonly ChatSpaceAuthority $authority, private readonly ChatAdmissionSnapshotReader $snapshots, private readonly ChatSpaceName $names, private readonly RuntimeSettings $runtime) {}

    public function listing(Request $request, ChatScope $scope, bool $discover = false): array
    {
        return DB::transaction(function () use ($request, $scope, $discover): array {
            AccessMutationLock::acquire();
            $channelActor = $this->actor($request, $scope, ChatSpaceKind::Channel, ChatSpaceCapability::View);
            $groupActor = $discover ? null : $this->actor($request, $scope, ChatSpaceKind::PrivateGroup, ChatSpaceCapability::View);
            if ($channelActor === null && $groupActor === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $rows = [];
            if ($channelActor !== null) {
                $default = DefaultTeamChannel::find($scope);
                if (! $discover && $default !== null) {
                    $space = $default->materialized_space_id === null ? null : DB::table('chat_spaces')->useWritePdo()->where('team_id', $scope->teamId)->where('id', $default->channel_id)->whereNull('archived_at')->first();
                    if ($space !== null || $default->materialized_space_id === null) {
                        $rows[] = $this->item($request, $channelActor, ChatSpaceKind::Channel, $default->channel_id, DefaultTeamChannel::NAME, 'team', true, $space);
                    }
                }
                $rows = [...$rows, ...$this->custom($request, $channelActor, ChatSpaceKind::Channel, $discover)];
            }
            if ($groupActor !== null) {
                $rows = [...$rows, ...$this->custom($request, $groupActor, ChatSpaceKind::PrivateGroup, false)];
            }

            if (! $discover) {
                $rows = ChatRecentState::attach($scope, true, $rows);
                usort($rows, static fn (array $a, array $b): int => strcmp($b['recent']['last_message_at'] ?? '', $a['recent']['last_message_at'] ?? ''));
            }
            $policy = $this->runtime->read(ChatSettings::class);

            return ['data' => $rows, 'can_view_channels' => $channelActor !== null, 'can_view_groups' => $groupActor !== null, 'message_max_characters' => $policy->message_max_characters, 'markdown_enabled' => $policy->markdown_enabled, 'links_enabled' => $policy->links_enabled, 'policy_version' => $this->runtime->revision('chat', true)['version'], 'can_create_channel' => $channelActor !== null && $this->canCreate($request, $scope, ChatSpaceKind::Channel), 'can_create_group' => $groupActor !== null && $this->canCreate($request, $scope, ChatSpaceKind::PrivateGroup)];
        });
    }

    /** Caller holds the access mutation lock; return only admitted unread metadata. */
    public function alertsLocked(Request $request, ChatScope $scope, ChatSpaceKind $kind): array
    {
        $actor = $this->authority->actorLocked($request, $scope, $kind, ChatSpaceCapability::View);
        $snapshot = $this->snapshots->currentLocked($actor);
        $authority = hash('sha256', implode(':', $snapshot->columns()));
        $query = DB::table('chat_spaces as room')->useWritePdo()
            ->join('chat_space_participants as own', fn ($join) => $join
                ->on('own.space_id', '=', 'room.id')->on('own.team_id', '=', 'room.team_id'))
            ->where('room.team_id', $scope->teamId)->where('room.kind', $kind->value)
            ->where('own.membership_id', $actor->id)->whereNull('own.left_at')->whereNull('room.archived_at');
        foreach ($snapshot->columns() as $column => $version) {
            $query->where('own.'.$column, $version);
        }

        return ['authority' => $authority, 'rooms' => ChatRecentState::alerts($query, $scope, true, 'room', $kind->value, $authority)];
    }

    private function custom(Request $request, ChatParticipantIdentity $actor, ChatSpaceKind $kind, bool $discover): array
    {
        $query = DB::table('chat_spaces as space')->useWritePdo()->where('space.team_id', $actor->scope->teamId)
            ->where('space.kind', $kind->value)->whereNull('space.archived_at')->whereNotNull('space.visibility');
        if ($discover) {
            $query->where('space.visibility', 'team');
        } else {
            $query->whereExists(fn ($member) => $member->selectRaw('1')->from('chat_space_participants as participant')->whereColumn('participant.space_id', 'space.id')->where('participant.membership_id', $actor->id)->whereNull('participant.left_at'));
        }
        $items = [];
        foreach ($query->orderBy('space.id')->limit(100)->get(['space.*']) as $space) {
            $item = $this->item($request, $actor, $kind, $space->id, '', $space->visibility, false, $space);
            // Closed/revoked private membership is hidden. Only a policy-continuous readmit action
            // can expose an opaque own row, with a neutral label until current admission succeeds.
            if ($space->visibility === 'private' && $item['membership_state'] !== 'joined') {
                if (! $item['can_readmit']) {
                    continue;
                }
                $item['name'] = $kind === ChatSpaceKind::PrivateGroup ? 'Private group' : 'Private channel';
            } else {
                $item['name'] = $this->names->displayLocked($actor->scope, $kind, $space->id, $space->encrypted_name, $space->name_key_version);
            }
            $items[] = $item;
        }

        return $items;
    }

    private function item(Request $request, ChatParticipantIdentity $actor, ChatSpaceKind $kind, string $id, string $name, string $visibility, bool $builtIn, ?stdClass $space): array
    {
        $row = $space === null ? null : DB::table('chat_space_participants')->useWritePdo()->where('team_id', $actor->scope->teamId)->where('space_id', $id)->where('membership_id', $actor->id)->first();
        $joined = $row !== null && $row->left_at === null && ChatAdmissionSnapshot::fromRow($row)->matches($this->snapshots->currentLocked($actor));
        $state = $joined ? 'joined' : ($row === null ? 'not_joined' : 'readmit_required');
        $canJoin = ! $joined && ($builtIn || ($kind === ChatSpaceKind::Channel && $visibility === 'team')) && ($row === null || $row->role === 'member');
        $canSend = $joined && $this->actor($request, $actor->scope, $kind, ChatSpaceCapability::Send) !== null;
        $canReadmit = ! $builtIn && ! $joined && $row !== null && $row->left_at === null
            && ChatSpaceWindow::canReadmitPolicy(ChatAdmissionSnapshot::fromRow($row), $this->snapshots->currentLocked($actor))
            && ($row->role === 'member' || ($row->role === 'manager' && $this->actor($request, $actor->scope, $kind, ChatSpaceCapability::Manage) !== null));
        $canManage = ! $builtIn && $joined && $row->role === 'manager' && $this->actor($request, $actor->scope, $kind, ChatSpaceCapability::Manage) !== null;

        return ['id' => $id, 'kind' => $kind->value, 'name' => $name, 'visibility' => $visibility, 'built_in' => $builtIn, 'roster_version' => $space === null ? 1 : (int) $space->roster_version, 'membership_state' => $state, 'participant' => $row === null ? null : ['id' => (string) $row->id, 'epoch' => (int) $row->epoch, 'role' => $row->role], 'can_join' => $canJoin, 'can_readmit' => $canReadmit, 'can_send' => $canSend, 'can_manage' => $canManage];
    }

    private function canCreate(Request $request, ChatScope $scope, ChatSpaceKind $kind): bool
    {
        return $this->actor($request, $scope, $kind, ChatSpaceCapability::Create) !== null && $this->actor($request, $scope, $kind, ChatSpaceCapability::Manage) !== null;
    }

    private function actor(Request $request, ChatScope $scope, ChatSpaceKind $kind, ChatSpaceCapability $capability): ?ChatParticipantIdentity
    {
        try {
            return $this->authority->actorLocked($request, $scope, $kind, $capability);
        } catch (ChatAdmissionDenied) {
            return null;
        }
    }
}
