<?php

namespace App\Services\Chat;

use App\Jobs\SendChatInvalidation;
use App\Services\Realtime\Invalidation;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Throwable;

final class ChatRealtime
{
    public function afterCommit(ChatParticipantIdentity $author, string $conversation, string $message, int $authorEpoch, int $peerEpoch, int $version, string $state): void
    {
        if (! Invalidation::enabled()) {
            return;
        }
        // Capture bounded metadata only. The worker reauthorizes before delivery.
        $job = new SendChatInvalidation($author->scope->mode, $author->scope->teamId, $author->id, $conversation, $message, $authorEpoch, $peerEpoch, $version, $state, now()->timestamp);
        DB::afterCommit(static function () use ($job): void {
            try {
                Bus::dispatch($job);
            } catch (Throwable) {
                // A neutral signal cannot fail or replace the committed message.
            }
        });
    }
}
