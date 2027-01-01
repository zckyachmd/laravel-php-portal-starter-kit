<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatConversationKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Queries\Chat\ChatDirectConversationQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppAdminInvariant;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Services\Chat\Admission\ChatParticipantWindows;
use App\Services\Chat\ChatRecentState;
use App\Services\Realtime\Presence;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatScope;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use stdClass;

final class ChatDirectDirectory
{
    public const PAGE_SIZE = 25;

    public function __construct(
        private readonly ChatCurrentAuthority $authority,
        private readonly ChatAdmissionSnapshotReader $snapshots,
        private readonly ChatDirectRecipientAuthority $peers,
        private readonly ChatDirectConversationQuery $conversations,
        private readonly ChatParticipantWindows $windows,
        private readonly RuntimeSettings $settings,
        private readonly Presence $presence,
    ) {}

    /** @return array{recipients:list<array{identity:string,name:string}>,has_more:bool} */
    public function recipients(Request $request, ChatScope $scope, string $search, int $page): array
    {
        return DB::transaction(function () use ($request, $scope, $search, $page): array {
            AccessMutationLock::acquire();
            $actor = $this->authority->requireDirectCreateLocked($request, $scope);
            $rows = $this->eligible($scope)->where($this->identityColumn($scope), '<>', $actor->id)
                ->when($search !== '', fn (Builder $query) => $this->search($query, $search))
                ->orderByRaw('LOWER(users.name)')->orderBy($this->identityColumn($scope))
                ->offset(($page - 1) * self::PAGE_SIZE)->limit(self::PAGE_SIZE + 1)
                ->get([$this->identityColumn($scope).' as identity', 'users.name']);

            return [
                'recipients' => $rows->take(self::PAGE_SIZE)->map(fn ($row): array => ['identity' => (string) $row->identity, 'name' => (string) $row->name])->values()->all(),
                'has_more' => $rows->count() > self::PAGE_SIZE,
            ];
        });
    }

    /** No body, old history, last sequence, recipient contacts or unrelated membership projection. */
    public function index(Request $request, ChatScope $scope, string $search, int $page, ?string $focus = null): array
    {
        return DB::transaction(function () use ($request, $scope, $search, $page, $focus): array {
            AccessMutationLock::acquire();
            $actor = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);
            $snapshot = $this->snapshots->currentLocked($actor);
            $policy = $this->settings->read(ChatSettings::class);
            $canStart = $this->allows($request, $scope, true);
            $canSend = $this->allows($request, $scope, false);
            $query = $this->ownedRooms($scope, $actor);
            $columns = ['conversation.id as conversation_id', 'own.id as participant_id', 'own.epoch', 'own.left_at', 'peer.name', 'peer.identity', 'peer.presence_account_id', ...array_map(fn ($column) => 'own.'.$column, ChatAdmissionSnapshot::COLUMNS)];
            // Independently resolve exactly one current owned conversation, never relax scope or eligibility.
            $focusedRow = $focus === null ? null : (clone $query)->where('conversation.id', $focus)->first($columns);
            if ($search !== '') {
                $this->search($query, $search, 'peer.name');
            }
            $latest = ChatRecentState::latest($scope, false, 'conversation')->whereNull('own.left_at');
            foreach ($snapshot->columns() as $column => $version) {
                $latest->where('own.'.$column, $version);
            }
            $rows = $query->select($columns)->selectSub($latest, 'recent_at')
                ->orderByRaw('recent_at DESC NULLS LAST')->orderByRaw('LOWER(peer.name)')->orderBy('conversation.id')
                ->offset(($page - 1) * self::PAGE_SIZE)->limit(self::PAGE_SIZE + 1)->get();
            $presenceEnabled = $this->presence->enabled();
            $presenceAccounts = [];
            $entries = $rows->take(self::PAGE_SIZE)->map(function ($row) use ($actor, $snapshot, $canSend, $presenceEnabled, &$presenceAccounts): array {
                return $this->entry($row, $actor, $snapshot, $canSend, $presenceEnabled, $presenceAccounts);
            })->values();
            $focused = $focusedRow === null ? null : ($entries->firstWhere('conversation_id', $focus) ?? $this->entry($focusedRow, $actor, $snapshot, $canSend, $presenceEnabled, $presenceAccounts));
            // Exactly the returned page plus independently admitted focused row, never recipients or arbitrary IDs.
            $states = $this->presence->states(array_values($presenceAccounts));
            $project = static function (array $entry) use ($states, $presenceAccounts): array {
                $account = $presenceAccounts[$entry['conversation_id']] ?? null;
                if ($account !== null) {
                    $entry['presence'] = $states[$account] ?? 'unknown';
                }

                return $entry;
            };

            $projected = $entries->map($project)->all();
            $metadata = ChatRecentState::attach($scope, false, [...$projected, ...($focused === null ? [] : [$project($focused)])]);

            return [
                'conversations' => array_slice($metadata, 0, count($projected)),
                'focused' => $focused === null ? null : $metadata[count($projected)],
                'can_start' => $canStart,
                'authority_revision' => hash('sha256', implode(':', $snapshot->columns())),
                'message_max_characters' => $policy->message_max_characters,
                'markdown_enabled' => $policy->markdown_enabled,
                'links_enabled' => $policy->links_enabled,
                'has_more' => $rows->count() > self::PAGE_SIZE,
            ];
        });
    }

    /** Caller holds the access mutation lock and resolved the current actor. */
    public function alertsLocked(Request $request, ChatScope $scope): array
    {
        $actor = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);
        $snapshot = $this->snapshots->currentLocked($actor);
        $authority = hash('sha256', implode(':', $snapshot->columns()));
        $query = $this->ownedRooms($scope, $actor)->whereNull('own.left_at');
        foreach ($snapshot->columns() as $column => $version) {
            $query->where('own.'.$column, $version);
        }

        return ['authority' => $authority, 'rooms' => ChatRecentState::alerts($query, $scope, false, 'conversation', 'direct', $authority)];
    }

    private function ownedRooms(ChatScope $scope, ChatParticipantIdentity $actor): Builder
    {
        $eligible = $this->eligible($scope)->select([$this->identityColumn($scope).' as identity', 'users.name', 'users.id as presence_account_id']);
        $team = $scope->mode === TeamsMode::TeamWorkspace;
        $first = $team ? 'direct_first_membership_id' : 'direct_first_user_id';
        $second = $team ? 'direct_second_membership_id' : 'direct_second_user_id';
        $identity = $team ? 'membership_id' : 'user_id';
        $query = DB::table('chat_conversations as conversation')->useWritePdo()
            ->join('chat_conversation_participants as own', 'own.conversation_id', '=', 'conversation.id')
            ->joinSub($eligible, 'peer', function ($join) use ($first, $second, $actor): void {
                $join->on(function ($condition) use ($first, $second, $actor): void {
                    $condition->where('conversation.'.$first, $actor->id)->on('conversation.'.$second, '=', 'peer.identity');
                })->orOn(function ($condition) use ($first, $second, $actor): void {
                    $condition->where('conversation.'.$second, $actor->id)->on('conversation.'.$first, '=', 'peer.identity');
                });
            })
            ->where('own.'.$identity, $actor->id)->where('conversation.kind', 'direct')->whereNull('conversation.archived_at');
        if ($team) {
            $query->where('conversation.team_id', $scope->teamId)->where('own.team_id', $scope->teamId);
        }

        return $query;
    }

    /**
     * @param  array<string,string>  $presenceAccounts  Internal exact conversation-to-account mapping only.
     * @return array{conversation_id:string,participant_id:string,epoch:int,peer_identity:string,name:string,requires_readmission:bool,refresh_on_open:bool,can_send:bool}
     */
    private function entry(stdClass $row, ChatParticipantIdentity $actor, ChatAdmissionSnapshot $snapshot, bool $canSend, bool $presenceEnabled, array &$presenceAccounts): array
    {
        $admitted = ChatAdmissionSnapshot::fromRow($row);
        $stale = $row->left_at !== null || ! $admitted->matches($snapshot);
        $refreshOnOpen = $row->left_at === null
            && $snapshot->accessRevision > $admitted->accessRevision
            && $snapshot->authPolicyVersion === $admitted->authPolicyVersion
            && $snapshot->chatPolicyVersion === $admitted->chatPolicyVersion
            && $snapshot->securityVersion === $admitted->securityVersion;
        $continuous = ! $stale && ($canSend || $presenceEnabled) && $this->peerContinuous($actor, (string) $row->conversation_id);
        if ($presenceEnabled && $continuous) {
            $presenceAccounts[(string) $row->conversation_id] = (string) $row->presence_account_id;
        }

        return [
            'conversation_id' => (string) $row->conversation_id,
            'participant_id' => (string) $row->participant_id,
            'epoch' => ChatAdmissionSnapshot::counter($row->epoch, false),
            'peer_identity' => (string) $row->identity,
            'name' => (string) $row->name,
            'requires_readmission' => $stale,
            'refresh_on_open' => $refreshOnOpen,
            'can_send' => $canSend && $continuous,
        ];
    }

    public function readmit(Request $request, ChatScope $scope, string $conversation, int $epoch): ChatParticipantWindowRecord
    {
        return DB::transaction(function () use ($request, $scope, $conversation, $epoch): ChatParticipantWindowRecord {
            AccessMutationLock::acquire();
            $actor = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);
            $row = $this->conversations->lock($actor, $conversation);
            $this->peers->requireEligibleLocked($row->peer);

            return $this->windows->readmitDirectLocked($actor, $conversation, $epoch);
        });
    }

    private function allows(Request $request, ChatScope $scope, bool $create): bool
    {
        try {
            if ($create) {
                $this->authority->requireDirectCreateLocked($request, $scope);
            } else {
                $this->authority->requireSendLocked($request, $scope, ChatConversationKind::Direct);
            }

            return true;
        } catch (ChatAdmissionDenied $denied) {
            if ($denied->reason !== ChatAdmissionDenial::ScopeDenied) {
                throw $denied;
            }

            return false;
        }
    }

    private function peerContinuous(ChatParticipantIdentity $actor, string $conversation): bool
    {
        try {
            $this->peers->requireLocked($this->conversations->lock($actor, $conversation));

            return true;
        } catch (ChatAdmissionDenied) {
            return false;
        }
    }

    private function identityColumn(ChatScope $scope): string
    {
        return $scope->mode === TeamsMode::TeamWorkspace ? 'membership.id' : 'users.id';
    }

    private function eligible(ChatScope $scope): Builder
    {
        if ($scope->mode === TeamsMode::SingleWorkspace) {
            return AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, 'chat.view']);
        }

        return TeamWorkspaceAccess::activeMemberships()
            ->join('users', 'users.id', '=', 'membership.user_id')
            ->join('teams as chat_team', 'chat_team.id', '=', 'membership.team_id')
            ->where('membership.team_id', $scope->teamId)->where('chat_team.active', true)
            ->whereExists(function (Builder $query): void {
                $query->selectRaw('1')->from('team_role_assignments as assignment')
                    ->join('team_roles as role', fn ($join) => $join->on('role.team_id', '=', 'assignment.team_id')->on('role.id', '=', 'assignment.team_role_id'))
                    ->join('team_role_permissions as permission', fn ($join) => $join->on('permission.team_id', '=', 'role.team_id')->on('permission.team_role_id', '=', 'role.id'))
                    ->whereColumn('assignment.membership_id', 'membership.id')->whereColumn('assignment.team_id', 'membership.team_id')
                    ->where('role.active', true)->where('permission.permission_key', 'team.chat.view');
            });
    }

    private function search(Builder $query, string $search, string $column = 'users.name'): Builder
    {
        $literal = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search));

        return $query->whereRaw("LOWER({$column}) LIKE ? ESCAPE '!'", ['%'.$literal.'%']);
    }
}
