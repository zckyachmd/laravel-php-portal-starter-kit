<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Jobs\SendChatSpaceInvalidation;
use App\Services\Realtime\Invalidation;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ChatSpaceRealtime
{
    public function afterCommit(ChatParticipantIdentity $actor, ChatSpaceKind $kind, string $space, string $message, int $authorEpoch, int $sequence, int $version, string $state): void
    {
        if (! Invalidation::enabled() || $actor->scope->teamId === null) {
            return;
        }

        // Capture at most the configured absolute seat cap, including exact recipient epochs.
        $recipients = DB::table('chat_space_participants')->useWritePdo()->where('space_id', $space)->where('team_id', $actor->scope->teamId)
            ->where('membership_id', '<>', $actor->id)->whereNull('left_at')->where('joined_after_sequence', '<', $sequence)
            ->orderBy('id')->limit(200)->get(['id', 'epoch'])->map(fn ($row) => ['id' => (string) $row->id, 'epoch' => (int) $row->epoch])->all();
        if ($recipients === []) {
            return;
        }
        $job = new SendChatSpaceInvalidation($actor->scope->teamId, $kind, $actor->id, $space, $message, $authorEpoch, $version, $state, now()->timestamp, $recipients);
        DB::afterCommit(static function () use ($job): void {
            try {
                Bus::dispatch($job);
            } catch (Throwable) {
                // The durable message is independent from optional transport.
            }
        });
    }
}
