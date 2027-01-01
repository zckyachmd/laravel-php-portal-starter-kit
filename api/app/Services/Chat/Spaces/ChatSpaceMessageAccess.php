<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\ChatSpace;
use App\Models\ChatSpaceParticipant;
use App\Services\Chat\Admission\ChatAdmissionSnapshotReader;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\Admission\ChatParticipantWindowRecord;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Spaces\ChatSpaceWindow;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Current exact member and space window, never usable outside the caller's mutation transaction. */
final class ChatSpaceMessageAccess
{
    public function __construct(private readonly ChatSpaceAuthority $authority, private readonly ChatAdmissionSnapshotReader $snapshots) {}

    /** @return array{ChatParticipantIdentity,stdClass,ChatParticipantWindowRecord} */
    public function locked(Request $request, ChatScope $scope, ChatSpaceKind $kind, string $id, int $epoch, ChatSpaceCapability $capability): array
    {
        if (DB::transactionLevel() < 1 || ! Str::isUuid($id) || $scope->teamId === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $actor = $this->authority->actorLocked($request, $scope, $kind, $capability);
        $space = ChatSpace::query()->useWritePdo()->inTeam($scope->teamId)->where('id', $id)->where('kind', $kind->value)->active()->toBase()->lockForUpdate()->first();
        $participant = ChatSpaceParticipant::query()->useWritePdo()->forTeamMember($scope->teamId, $id, $actor->id)->toBase()->lockForUpdate()->first();
        if ($space === null || $participant === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $window = new ChatParticipantWindow(ChatAdmissionSnapshot::counter($participant->epoch, false), ChatAdmissionSnapshot::counter($participant->joined_after_sequence, true), ChatAdmissionSnapshot::counter($participant->last_read_sequence, true));
        $window = ChatSpaceWindow::current($window, ChatAdmissionSnapshot::fromRow($participant), $this->snapshots->currentLocked($actor), $participant->left_at !== null, $epoch, ChatAdmissionSnapshot::counter($space->last_sequence, true));

        return [$actor, $space, new ChatParticipantWindowRecord((string) $participant->id, $window)];
    }
}
