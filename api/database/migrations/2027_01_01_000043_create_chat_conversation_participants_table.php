<?php

use App\Enums\Installation\TeamsMode;
use App\Services\Installation\SchemaChecks;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;

        Schema::create('chat_conversation_participants', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->uuid('conversation_id');
            if ($teams) {
                // Identity is derived from the exact existing membership; do not duplicate
                // a mutable user ID beside a membership belonging to another user.
                $table->uuid('team_id');
                $table->uuid('membership_id');
                $table->foreign(['team_id', 'conversation_id'], 'chat_participant_conversation_scope_fk')
                    ->references(['team_id', 'id'])->on('chat_conversations')->restrictOnDelete();
                $table->foreign(['team_id', 'membership_id'], 'chat_participant_membership_scope_fk')
                    ->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
                $table->unique(['conversation_id', 'membership_id'], 'chat_participant_membership_unique');
                $table->index(['team_id', 'membership_id', 'left_at'], 'chat_participant_membership_lookup');
            } else {
                $table->foreign('conversation_id')->references('id')->on('chat_conversations')->restrictOnDelete();
                $table->foreignUuid('user_id')->constrained('users')->restrictOnDelete();
                $table->unique(['conversation_id', 'user_id'], 'chat_participant_account_unique');
                $table->index(['user_id', 'left_at'], 'chat_participant_account_lookup');
            }
            $table->unique(['conversation_id', 'id'], 'chat_participant_conversation_unique');
            $table->unsignedBigInteger('epoch')->default(1);
            $table->unsignedBigInteger('joined_after_sequence')->default(0);
            $table->unsignedBigInteger('last_read_sequence')->default(0);
            // Server-selected admission generations; no default that can fabricate continuity.
            $table->unsignedBigInteger('admitted_access_revision');
            $table->unsignedBigInteger('admitted_auth_policy_version');
            $table->unsignedBigInteger('admitted_chat_policy_version');
            $table->unsignedBigInteger('admitted_security_version');
            $table->timestamp('joined_at');
            $table->timestamp('left_at')->nullable();
            $table->boolean('muted')->default(false);
            $table->timestamps();
        });

        $max = 9007199254740990;
        SchemaChecks::strictCheck('chat_conversation_participants', 'chat_participant_generations', "{row}admitted_access_revision BETWEEN 1 AND {$max} AND {row}admitted_auth_policy_version BETWEEN 1 AND {$max} AND {row}admitted_chat_policy_version BETWEEN 1 AND {$max} AND {row}admitted_security_version BETWEEN 0 AND {$max}");
        SchemaChecks::strictCheck('chat_conversation_participants', 'chat_participant_window', "{row}epoch BETWEEN 1 AND {$max} AND {row}joined_after_sequence BETWEEN 0 AND {$max} AND {row}last_read_sequence BETWEEN {row}joined_after_sequence AND {$max} AND ({row}left_at IS NULL OR {row}left_at >= {row}joined_at)");
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_conversation_participants');
    }
};
