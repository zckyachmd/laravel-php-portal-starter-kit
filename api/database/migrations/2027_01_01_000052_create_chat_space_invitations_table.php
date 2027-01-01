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

        Schema::create('chat_space_invitations', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->uuid('space_id');
            $table->uuid('inviter_participant_id');
            $table->foreign(['space_id', 'inviter_participant_id'], 'chat_space_invite_inviter_fk')->references(['space_id', 'id'])->on('chat_space_participants')->restrictOnDelete();
            if ($teams) {
                $table->uuid('team_id');
                $table->uuid('recipient_membership_id');
                $table->foreign(['team_id', 'space_id'], 'chat_space_invite_scope_fk')->references(['team_id', 'id'])->on('chat_spaces')->restrictOnDelete();
                $table->foreign(['team_id', 'recipient_membership_id'], 'chat_space_invite_recipient_fk')->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
                $table->unique(['space_id', 'recipient_membership_id'], 'chat_space_invite_recipient_unique');
            } else {
                $table->foreign('space_id')->references('id')->on('chat_spaces')->restrictOnDelete();
                $table->foreignUuid('recipient_user_id')->constrained('users')->restrictOnDelete();
                $table->unique(['space_id', 'recipient_user_id'], 'chat_space_invite_recipient_unique');
            }
            $table->unsignedBigInteger('inviter_epoch');
            $table->unsignedBigInteger('revision')->default(1);
            $table->enum('state', ['pending', 'accepted', 'declined', 'revoked']);
            $table->timestamp('expires_at');
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['state', 'expires_at']);
        });

        $max = 9007199254740990;
        SchemaChecks::strictCheck('chat_space_invitations', 'chat_space_invitation_shape', "{row}inviter_epoch BETWEEN 1 AND {$max} AND {row}revision BETWEEN 1 AND {$max} AND {row}expires_at > {row}created_at AND (({row}state = 'pending' AND {row}resolved_at IS NULL) OR ({row}state <> 'pending' AND {row}resolved_at IS NOT NULL AND {row}resolved_at >= {row}created_at))");
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_space_invitations');
    }
};
