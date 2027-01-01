<?php

namespace App\Services\Chat;

use App\Models\ChatMessage;
use App\Models\ChatSpaceMessage;
use App\Services\Access\AccessMutationLock;
use App\Services\Installation\InstallationProfile;
use Illuminate\Support\Facades\DB;

/** Retention runs even while Chat is OFF, with no key needed and no content projection. */
final class ChatRetentionPruner
{
    private const BATCH = 100;

    public function __construct(private readonly InstallationProfile $profile) {}

    public function pruneExpired(): void
    {
        $this->pruneSpaces();

        $cutoff = now();
        if (! DB::table('chat_conversation_message_operations')->useWritePdo()->where('expires_at', '<=', $cutoff)->exists()
            && ! ChatMessage::query()->useWritePdo()->expiredAt($cutoff)->toBase()->exists()) {
            return;
        }
        DB::transaction(function (): void {
            AccessMutationLock::acquire();
            $this->profile->verifyMarker();
            $now = now();
            $receipts = DB::table('chat_conversation_message_operations')->useWritePdo()->where('expires_at', '<=', $now)
                ->orderBy('expires_at')->limit(self::BATCH)->lockForUpdate()->get(['conversation_id', 'author_participant_id', 'client_operation_id']);
            foreach ($receipts as $receipt) {
                DB::table('chat_conversation_message_operations')->where('conversation_id', $receipt->conversation_id)
                    ->where('author_participant_id', $receipt->author_participant_id)->where('client_operation_id', $receipt->client_operation_id)
                    ->where('expires_at', '<=', $now)->delete();
            }
            $messages = ChatMessage::query()->useWritePdo()->expiredAt($now)->toBase()
                ->orderBy('expires_at')->limit(self::BATCH)->lockForUpdate()->get(['conversation_id', 'id']);
            foreach ($messages as $message) {
                // Operation receipts cascade. Conversation high-watermark and participant epochs never rewind.
                $notice = DB::table('chat_conversation_notice_sources')->where('message_id', $message->id)->value('notice_id');
                if ($notice !== null) {
                    DB::table('account_notices')->where('id', $notice)->delete();
                }
                DB::table('chat_conversation_messages')->where('conversation_id', $message->conversation_id)->where('id', $message->id)->where('expires_at', '<=', $now)->delete();
            }
        });
    }

    private function pruneSpaces(): void
    {
        $cutoff = now();
        if (! DB::table('chat_space_message_operations')->useWritePdo()->where('expires_at', '<=', $cutoff)->exists() && ! ChatSpaceMessage::query()->useWritePdo()->expiredAt($cutoff)->toBase()->exists()) {
            return;
        }
        DB::transaction(function (): void {
            AccessMutationLock::acquire();
            $this->profile->verifyMarker();
            $now = now();
            $receipts = DB::table('chat_space_message_operations')->useWritePdo()->where('expires_at', '<=', $now)->orderBy('expires_at')->limit(self::BATCH)->lockForUpdate()->get(['space_id', 'author_participant_id', 'client_operation_id']);
            foreach ($receipts as $receipt) {
                DB::table('chat_space_message_operations')->where('space_id', $receipt->space_id)->where('author_participant_id', $receipt->author_participant_id)->where('client_operation_id', $receipt->client_operation_id)->where('expires_at', '<=', $now)->delete();
            }
            $messages = ChatSpaceMessage::query()->useWritePdo()->expiredAt($now)->toBase()->orderBy('expires_at')->limit(self::BATCH)->lockForUpdate()->get(['space_id', 'id']);
            foreach ($messages as $message) {
                DB::table('chat_space_messages')->where('space_id', $message->space_id)->where('id', $message->id)->where('expires_at', '<=', $now)->delete();
            }
        });
    }
}
