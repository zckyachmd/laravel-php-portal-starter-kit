<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\User;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Spaces\ChatSpaceWindow;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Re-read current authority without session or content projection, inside the shared mutation lock. */
final class ChatSpaceDeliveryAuthority
{
    public function __construct(private readonly ChatSpaceAuthority $authority, private readonly ChatAdmissionSnapshotReader $snapshots) {}

    /** @return array{User,ChatParticipantWindow} */
    public function currentLocked(ChatScope $scope, ChatSpaceKind $kind, stdClass $space, stdClass $participant, int $epoch, ChatSpaceCapability $capability): array
    {
        $identity = new ChatParticipantIdentity($scope, (string) $participant->membership_id);
        $user = $this->authority->peerLocked($identity, $kind, $capability);
        $window = new ChatParticipantWindow(
            ChatAdmissionSnapshot::counter($participant->epoch, false),
            ChatAdmissionSnapshot::counter($participant->joined_after_sequence, true),
            ChatAdmissionSnapshot::counter($participant->last_read_sequence, true),
        );

        return [$user, ChatSpaceWindow::current($window, ChatAdmissionSnapshot::fromRow($participant), $this->snapshots->currentLocked($identity), $participant->left_at !== null, $epoch, ChatAdmissionSnapshot::counter($space->last_sequence, true))];
    }

    /** @return array{User,ChatParticipantWindow}|null */
    public function recipientLocked(ChatScope $scope, ChatSpaceKind $kind, stdClass $space, string $participantId, int $epoch, int $sequence, string $authorIdentity): ?array
    {
        $row = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $space->id)->where('team_id', $scope->teamId)->where('id', $participantId)->where('membership_id', '<>', $authorIdentity)->where('epoch', $epoch)->lockForUpdate()->first();
        if ($row === null) {
            return null;
        }
        try {
            $result = $this->currentLocked($scope, $kind, $space, $row, $epoch, ChatSpaceCapability::View);

            return $result[1]->contains($sequence) ? $result : null;
        } catch (ChatAdmissionDenied) {
            return null;
        }
    }

    /** @return array{stdClass,int} */
    public function messageLocked(ChatScope $scope, ChatSpaceKind $kind, string $spaceId, string $messageId, string $authorIdentity, int $authorEpoch, int $version, string $state): array
    {
        $space = DB::table('chat_spaces')->useWritePdo()->where('id', $spaceId)->where('team_id', $scope->teamId)->where('kind', $kind->value)->whereNull('archived_at')->lockForUpdate()->first();
        $author = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $spaceId)->where('team_id', $scope->teamId)->where('membership_id', $authorIdentity)->where('epoch', $authorEpoch)->lockForUpdate()->first();
        if ($space === null || $author === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        [, $window] = $this->currentLocked($scope, $kind, $space, $author, $authorEpoch, ChatSpaceCapability::Send);
        $message = DB::table('chat_space_messages')->useWritePdo()->where('space_id', $spaceId)->where('id', $messageId)
            ->where('author_participant_id', $author->id)->where('author_epoch', $authorEpoch)->where('version', $version)->where('state', $state)->where('expires_at', '>', now())->first(['sequence']);
        if ($message === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $sequence = ChatAdmissionSnapshot::counter($message->sequence, false);
        if ($sequence > (int) $space->last_sequence || ! $window->contains($sequence)) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return [$space, $sequence];
    }
}
