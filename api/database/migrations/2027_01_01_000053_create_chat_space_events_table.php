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
        $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;

        Schema::create('chat_space_events', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->uuid('space_id');
            if ($teams) {
                $table->uuid('team_id');
                $table->uuid('actor_membership_id');
                $table->foreign(['team_id', 'space_id'], 'chat_space_event_scope_fk')->references(['team_id', 'id'])->on('chat_spaces')->restrictOnDelete();
                $table->foreign(['team_id', 'actor_membership_id'], 'chat_space_event_actor_fk')->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
            } else {
                $table->foreign('space_id')->references('id')->on('chat_spaces')->restrictOnDelete();
                $table->foreignUuid('actor_user_id')->constrained('users')->restrictOnDelete();
            }
            $table->enum('action', ['created', 'renamed', 'joined', 'left', 'invite.issued', 'invite.accepted', 'invite.declined', 'invite.revoked', 'manager.transferred', 'member.removed', 'archived']);
            $table->unsignedBigInteger('roster_version');
            $table->uuid('target_ref')->nullable();
            $table->timestamp('created_at');
            $table->unique(['space_id', 'roster_version']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_space_events');
    }
};
