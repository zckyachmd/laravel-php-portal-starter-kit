<?php

use App\Enums\Installation\TeamsMode;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::create('chat_space_notice_sources', function (Blueprint $table): void {
            $table->foreignUuid('notice_id')->primary()->constrained('account_notices')->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->uuid('team_id');
            $table->uuid('space_id');
            $table->uuid('message_id');
            $table->uuid('author_identity');
            $table->uuid('recipient_participant_id');
            $table->unsignedBigInteger('author_epoch');
            $table->unsignedBigInteger('recipient_epoch');
            $table->unsignedBigInteger('push_preference_version')->nullable();
            $table->foreign(['team_id', 'space_id'], 'chat_space_notice_team_fk')->references(['team_id', 'id'])->on('chat_spaces')->cascadeOnDelete();
            $table->foreign(['space_id', 'message_id'], 'chat_space_notice_message_fk')->references(['space_id', 'id'])->on('chat_space_messages')->cascadeOnDelete();
            $table->foreign(['space_id', 'recipient_participant_id'], 'chat_space_notice_recipient_fk')->references(['space_id', 'id'])->on('chat_space_participants')->cascadeOnDelete();
            $table->unique(['message_id', 'recipient_participant_id'], 'chat_space_notice_recipient_unique');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('chat_space_notice_sources');
    }
};
