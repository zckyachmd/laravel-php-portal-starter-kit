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
    public function __construct(private readonly InstallationProfile $profile) {}

    public function admitDirectLocked(ChatParticipantIdentity $identity, string $conversationId): ChatParticipantWindowRecord
    {
        $conversation = $this->lockDirect($identity, $conversationId, true);
        $high = $this->counter($conversation->last_sequence, true);
        $query = $this->participant($identity, $conversationId);
        $row = (clone $query)->lockForUpdate()->first(['id', 'epoch', 'joined_after_sequence', 'last_read_sequence', 'left_at']);
        $now = now();
        if ($row === null) {
            $id = (string) Str::uuid7();
            $window = new ChatParticipantWindow(1, $high, $high);
            $scope = $identity->scope->mode === TeamsMode::TeamWorkspace
                ? ['team_id' => $identity->scope->teamId, 'membership_id' => $identity->id]
                : ['user_id' => $identity->id];
            DB::table('chat_participants')->insert([
                ...$scope,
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
        if ($row->left_at === null) {
            // An active row is not continuity evidence: eligibility may have been lost and
            // restored using the same membership UUID without a Chat client observing it.
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ContinuityUnproven);
        }
        $previous = $this->window($row);
        if ($previous->epoch >= ChatParticipantWindow::MAX_SEQUENCE || $high < $previous->lastReadSequence) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
        $next = new ChatParticipantWindow($previous->epoch + 1, $high, $high);
        $changed = $query->where('id', $row->id)->where('epoch', $previous->epoch)->whereNotNull('left_at')->update([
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

    /**
     * Future authoritative loss hook only. Exact existing identity, conversation and epoch.
     * Closing remains possible after account/team/archive/module loss; never reopens itself.
     */
    public function closeDirectLocked(ChatParticipantIdentity $identity, string $conversationId, int $expectedEpoch): void
    {
        $this->lockDirect($identity, $conversationId, false);
        $query = $this->participant($identity, $conversationId);
        $row = (clone $query)->lockForUpdate()->first(['id', 'epoch', 'joined_at', 'left_at']);
        if ($row === null || $this->counter($row->epoch, false) !== $expectedEpoch) {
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
            return new ChatParticipantWindow($this->counter($row->epoch, false), $this->counter($row->joined_after_sequence, true), $this->counter($row->last_read_sequence, true));
        } catch (InvalidArgumentException) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
    }

    private function counter(mixed $value, bool $zeroAllowed): int
    {
        if (! is_int($value) && (! is_string($value) || preg_match('/\A(?:0|[1-9][0-9]{0,15})\z/D', $value) !== 1)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }
        $counter = (int) $value;
        if ($counter < ($zeroAllowed ? 0 : 1) || $counter > ChatParticipantWindow::MAX_SEQUENCE) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::InvalidWindow);
        }

        return $counter;
    }
}
