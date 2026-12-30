<?php

namespace App\Chat\Admission;

use App\Chat\ChatDirectPair;
use App\Chat\ChatParticipantWindow;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use LogicException;
use stdClass;

/**
 * Internal persistence primitive, not authorization. Call only with a verified identity
 * under the shared access mutation lock. The public admission orchestrator resolves it.
 * No read grant, writer or channel admission is implemented.
 */
final class ChatParticipantWindows
{
    public function __construct(private readonly InstallationProfile $profile, private readonly ChatAdmissionSnapshotReader $snapshots) {}

    /** First admission or an exactly continuous active window; never reopens a prior epoch. */
    public function admitDirectLocked(ChatParticipantIdentity $identity, string $conversationId): ChatParticipantWindowRecord
    {
        $current = $this->snapshots->currentLocked($identity);
        $conversation = $this->lockDirect($identity, $conversationId, true);
        $high = ChatAdmissionSnapshot::counter($conversation->last_sequence, true);
        $query = $this->participant($identity, $conversationId);
        $row = $this->lockParticipant($query);
        if ($row !== null) {
            return $this->continuousRecord($row, $current, $high);
        }
        $now = now();
        $id = (string) Str::uuid7();
        $window = new ChatParticipantWindow(1, $high, $high);
        $scope = $identity->scope->mode === TeamsMode::TeamWorkspace
            ? ['team_id' => $identity->scope->teamId, 'membership_id' => $identity->id]
            : ['user_id' => $identity->id];
        DB::table('chat_participants')->insert([
            ...$scope,
            ...$current->columns(),
            'id' => $id,
            'conversation_id' => $conversationId,
            'epoch' => $window->epoch,
            'joined_after_sequence' => $window->joinedAfterSequence,
            'last_read_sequence' => $window->lastReadSequence,
            'joined_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return new ChatParticipantWindowRecord($id, $window);
    }

    /** Metadata-only continuity check, bound to the expected current viewer epoch. */
    public function currentDirectLocked(ChatParticipantIdentity $identity, string $conversationId, int $expectedEpoch): ChatParticipantWindowRecord
    {
        $current = $this->snapshots->currentLocked($identity);
        $conversation = $this->lockDirect($identity, $conversationId, true);
        $row = $this->lockParticipant($this->participant($identity, $conversationId));
        if ($row === null || ChatAdmissionSnapshot::counter($row->epoch, false) !== $expectedEpoch) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }

        return $this->continuousRecord($row, $current, ChatAdmissionSnapshot::counter($conversation->last_sequence, true));
    }

    /**
     * Separate explicit prospective admission; no automatic refresh or reopening.
     * The trusted caller must reauthorize the current actor and expected old epoch.
     */
    public function readmitDirectLocked(ChatParticipantIdentity $identity, string $conversationId, int $expectedEpoch): ChatParticipantWindowRecord
    {
        $current = $this->snapshots->currentLocked($identity);
        $conversation = $this->lockDirect($identity, $conversationId, true);
        $high = ChatAdmissionSnapshot::counter($conversation->last_sequence, true);
        $query = $this->participant($identity, $conversationId);
        $row = $this->lockParticipant($query);
        if ($row === null || ChatAdmissionSnapshot::counter($row->epoch, false) !== $expectedEpoch) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }
        $admitted = ChatAdmissionSnapshot::fromRow($row);
        if ($row->left_at === null && $admitted->matches($current)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ReadmissionNotNeeded);
        }
        $previous = $this->window($row);
        if (! $current->isMonotonicFrom($admitted) || $previous->epoch >= ChatParticipantWindow::MAX_SEQUENCE || $high < $previous->lastReadSequence) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
        $now = now();
        if ($now->lessThan($row->joined_at) || ($row->left_at !== null && $now->lessThan($row->left_at))) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
        $next = new ChatParticipantWindow($previous->epoch + 1, $high, $high);
        // Atomically retire the prior epoch even if the loss was unobserved by clients.
        // The same participant UUID remains; old epoch/cursor cannot match the new row.
        $changed = $query->where('id', $row->id)->where('epoch', $expectedEpoch)
            ->where($admitted->columns())->where('left_at', $row->left_at)->update([
                ...$current->columns(),
                'epoch' => $next->epoch,
                'joined_after_sequence' => $next->joinedAfterSequence,
                'last_read_sequence' => $next->lastReadSequence,
                'joined_at' => $now,
                'left_at' => null,
                'updated_at' => $now,
            ]);
        if ($changed !== 1) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }

        return new ChatParticipantWindowRecord((string) $row->id, $next);
    }

    private function lockParticipant(Builder $query): ?stdClass
    {
        return (clone $query)->lockForUpdate()->first([
            'id', 'epoch', 'joined_after_sequence', 'last_read_sequence', 'joined_at', 'left_at',
            ...ChatAdmissionSnapshot::COLUMNS,
        ]);
    }

    private function continuousRecord(stdClass $row, ChatAdmissionSnapshot $current, int $high): ChatParticipantWindowRecord
    {
        if ($row->left_at !== null || ! ChatAdmissionSnapshot::fromRow($row)->matches($current)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ContinuityUnproven);
        }
        $window = $this->window($row);
        if ($high < $window->lastReadSequence) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }

        return new ChatParticipantWindowRecord((string) $row->id, $window);
    }

    /**
     * Future authoritative loss hook only. Exact existing identity, conversation and epoch.
     * Closing remains possible after account/team/archive/module loss; never reopens itself.
     */
    public function closeDirectLocked(ChatParticipantIdentity $identity, string $conversationId, int $expectedEpoch): void
    {
        $this->lockDirect($identity, $conversationId, false);
        $query = $this->participant($identity, $conversationId);
        $row = (clone $query)->lockForUpdate()->first(['id', 'epoch', 'joined_at', 'left_at']);
        if ($row === null || ChatAdmissionSnapshot::counter($row->epoch, false) !== $expectedEpoch) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }
        if ($row->left_at !== null) {
            return;
        }
        $now = now();
        // Do not write a timestamp earlier than the authoritative admission interval.
        if ($now->lessThan($row->joined_at)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
        $changed = $query->where('id', $row->id)->where('epoch', $expectedEpoch)->whereNull('left_at')->update([
            'left_at' => $now,
            'updated_at' => $now,
        ]);
        if ($changed !== 1) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }
    }

    private function lockDirect(ChatParticipantIdentity $identity, string $conversationId, bool $requireActive): stdClass
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat admission requires a transaction.');
        }
        $scope = $identity->scope;
        if ($this->profile->verifyMarker() !== $scope->mode || ! Str::isUuid($conversationId)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $team = $scope->mode === TeamsMode::TeamWorkspace;
        $query = DB::table('chat_conversations')->useWritePdo()->where('id', $conversationId)->where('kind', 'direct');
        if ($team) {
            $query->where('team_id', $scope->teamId);
        }
        if ($requireActive) {
            $query->whereNull('archived_at');
        }
        $first = $team ? 'direct_first_membership_id' : 'direct_first_user_id';
        $second = $team ? 'direct_second_membership_id' : 'direct_second_user_id';
        $row = $query->lockForUpdate()->first(['last_sequence', $first, $second]);
        if ($row === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $pair = [(string) $row->{$first}, (string) $row->{$second}];
        try {
            $canonical = ChatDirectPair::canonical($scope, $pair[0], $pair[1]);
        } catch (InvalidArgumentException) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        if ($pair !== $canonical || ! in_array($identity->id, $canonical, true)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return $row;
    }

    private function participant(ChatParticipantIdentity $identity, string $conversationId): Builder
    {
        $query = DB::table('chat_participants')->useWritePdo()->where('conversation_id', $conversationId);

        return $identity->scope->mode === TeamsMode::TeamWorkspace
            ? $query->where('team_id', $identity->scope->teamId)->where('membership_id', $identity->id)
            : $query->where('user_id', $identity->id);
    }

    private function window(stdClass $row): ChatParticipantWindow
    {
        try {
            return new ChatParticipantWindow(ChatAdmissionSnapshot::counter($row->epoch, false), ChatAdmissionSnapshot::counter($row->joined_after_sequence, true), ChatAdmissionSnapshot::counter($row->last_read_sequence, true));
        } catch (InvalidArgumentException) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
    }
}
