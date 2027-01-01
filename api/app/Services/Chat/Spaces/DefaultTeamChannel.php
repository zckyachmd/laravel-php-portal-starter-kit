<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceEvent;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\Team;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Stable system-owned logical channel, materialized only by an actual authorized participant. */
final class DefaultTeamChannel
{
    public const NAME = 'General';

    public static function ensure(Team $team): void
    {
        if (! DB::table('teams')->useWritePdo()->where('id', $team->getKey())->where('active', true)->exists()) {
            return;
        }
        DB::table('chat_default_channels')->insertOrIgnore(['team_id' => $team->getKey(), 'channel_id' => (string) Str::uuid7(), 'created_at' => now()]);
    }

    public static function find(ChatScope $scope, ?string $channelId = null): ?stdClass
    {
        if ($scope->mode !== TeamsMode::TeamWorkspace) {
            return null;
        }

        return DB::table('chat_default_channels')->useWritePdo()->where('team_id', $scope->teamId)
            ->when($channelId !== null, fn ($query) => $query->where('channel_id', $channelId))->first();
    }

    /** Caller holds the shared access lock and has authorized actual team channel view. */
    public function materializeLocked(ChatParticipantIdentity $actor, string $id, int $expectedRoster, ?int $previousEpoch): void
    {
        $scope = $actor->scope;
        $default = self::find($scope, $id);
        if ($default === null || $default->materialized_space_id !== null) {
            return;
        }
        if (DB::transactionLevel() < 1 || $expectedRoster !== 1 || $previousEpoch !== null || $scope->teamId === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }
        $metadata = app(ChatSpaceName::class)->encryptedLocked($scope, ChatSpaceKind::Channel, $id, self::NAME);
        DB::table('chat_spaces')->insert(['id' => $id, 'team_id' => $scope->teamId, 'created_by_membership_id' => $actor->id, 'kind' => 'channel', ...$metadata, 'roster_version' => 1, 'last_sequence' => 0, 'created_at' => now(), 'updated_at' => now()]);
        if (DB::table('chat_default_channels')->where('team_id', $scope->teamId)->where('channel_id', $id)->whereNull('materialized_space_id')->update(['materialized_space_id' => $id]) !== 1) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }
        // The actor merely materialized an existing system channel. No manager participant or role is granted.
        ChatSpaceAudit::record($actor, $id, ChatSpaceEvent::Created, 1);
    }
}
