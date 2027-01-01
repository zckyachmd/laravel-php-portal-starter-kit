<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('chat_conversation_notice_sources', function (Blueprint $table): void {
            $table->foreignUuid('notice_id')->primary()->constrained('account_notices')->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->uuid('conversation_id');
            $table->uuid('message_id')->unique();
            $table->foreign(['conversation_id', 'message_id'], 'chat_conversation_notice_msg_scope_fk')->references(['conversation_id', 'id'])->on('chat_conversation_messages')->cascadeOnDelete();
            $table->uuid('team_id')->nullable();
            $table->uuid('author_identity');
            $table->unsignedBigInteger('author_epoch');
            $table->unsignedBigInteger('peer_epoch');
            $table->unsignedBigInteger('push_preference_version')->nullable();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_conversation_notice_sources');
    }
};
