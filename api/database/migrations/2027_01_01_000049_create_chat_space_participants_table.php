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

        Schema::create('chat_space_participants', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->uuid('space_id');
            if ($teams) {
                $table->uuid('team_id');
                $table->uuid('membership_id');
                $table->foreign(['team_id', 'space_id'], 'chat_space_participant_scope_fk')->references(['team_id', 'id'])->on('chat_spaces')->restrictOnDelete();
                $table->foreign(['team_id', 'membership_id'], 'chat_space_participant_membership_fk')->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
                $table->unique(['space_id', 'membership_id'], 'chat_space_participant_identity');
            } else {
                $table->foreign('space_id')->references('id')->on('chat_spaces')->restrictOnDelete();
                $table->foreignUuid('user_id')->constrained('users')->restrictOnDelete();
                $table->unique(['space_id', 'user_id'], 'chat_space_participant_identity');
            }
            $table->unique(['space_id', 'id'], 'chat_space_participant_space_unique');
            $table->enum('role', ['member', 'manager'])->default('member');
            $table->unsignedBigInteger('epoch');
            $table->unsignedBigInteger('joined_after_sequence');
            $table->unsignedBigInteger('last_read_sequence');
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
        SchemaChecks::strictCheck('chat_space_participants', 'chat_space_participant_shape', "{row}epoch BETWEEN 1 AND {$max} AND {row}joined_after_sequence BETWEEN 0 AND {$max} AND {row}last_read_sequence BETWEEN {row}joined_after_sequence AND {$max} AND {row}admitted_access_revision BETWEEN 1 AND {$max} AND {row}admitted_auth_policy_version BETWEEN 1 AND {$max} AND {row}admitted_chat_policy_version BETWEEN 1 AND {$max} AND {row}admitted_security_version BETWEEN 0 AND {$max} AND ({row}left_at IS NULL OR {row}left_at >= {row}joined_at)");
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_space_participants');
    }
};
