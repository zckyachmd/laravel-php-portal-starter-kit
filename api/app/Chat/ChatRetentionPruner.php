<?php

namespace App\Chat;

use App\Access\AccessMutationLock;
use App\Installation\InstallationProfile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Retention runs even while Chat is OFF, with no key needed and no content projection. */
final class ChatRetentionPruner
{
    private const BATCH = 100;

    public function __construct(private readonly InstallationProfile $profile) {}

    public function pruneExpired(): void
    {
        foreach (['chat_messages', 'chat_mentions', 'chat_message_operations'] as $table) {
            if (! Schema::hasTable($table)) {
                return; // Existing installations without the optional migration remain unchanged.
            }
        }
        $cutoff = now();
        if (! DB::table('chat_message_operations')->useWritePdo()->where('expires_at', '<=', $cutoff)->exists()
            && ! DB::table('chat_messages')->useWritePdo()->where('expires_at', '<=', $cutoff)->exists()) {
            return;
        }
        DB::transaction(function (): void {
            AccessMutationLock::acquire();
            $this->profile->verifyMarker();
            $now = now();
            $receipts = DB::table('chat_message_operations')->useWritePdo()->where('expires_at', '<=', $now)
                ->orderBy('expires_at')->limit(self::BATCH)->lockForUpdate()->get(['conversation_id', 'author_participant_id', 'client_operation_id']);
            foreach ($receipts as $receipt) {
                DB::table('chat_message_operations')->where('conversation_id', $receipt->conversation_id)
                    ->where('author_participant_id', $receipt->author_participant_id)->where('client_operation_id', $receipt->client_operation_id)
                    ->where('expires_at', '<=', $now)->delete();
            }
            $messages = DB::table('chat_messages')->useWritePdo()->where('expires_at', '<=', $now)
                ->orderBy('expires_at')->limit(self::BATCH)->lockForUpdate()->get(['conversation_id', 'id']);
            foreach ($messages as $message) {
                DB::table('chat_mentions')->where('conversation_id', $message->conversation_id)->where('message_id', $message->id)->delete();
                // Operation receipts cascade. Conversation high-watermark and participant epochs never rewind.
                DB::table('chat_messages')->where('conversation_id', $message->conversation_id)->where('id', $message->id)->where('expires_at', '<=', $now)->delete();
            }
        });
    }
}
