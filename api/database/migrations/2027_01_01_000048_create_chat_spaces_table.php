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

        Schema::create('chat_spaces', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->enum('kind', ['channel', 'private_group']);
            if ($teams) {
                $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
                $table->unique(['team_id', 'id'], 'chat_space_scope_unique');
                $table->uuid('created_by_membership_id');
                $table->foreign(['team_id', 'created_by_membership_id'], 'chat_space_creator_scope_fk')->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
            } else {
                $table->foreignUuid('created_by_user_id')->constrained('users')->restrictOnDelete();
            }
            $table->text('encrypted_name');
            $table->string('name_key_version', 64);
            // Scope-local keyed equality index; the key version matches the encrypted name.
            $table->char('channel_name_index', 64)->nullable();
            $table->unique($teams ? ['team_id', 'channel_name_index'] : ['channel_name_index'], 'chat_space_channel_name_unique');
            $table->unsignedBigInteger('roster_version')->default(1);
            $table->unsignedBigInteger('last_sequence')->default(0);
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
            $table->index($teams ? ['team_id', 'kind', 'archived_at'] : ['kind', 'archived_at'], 'chat_space_directory_lookup');
            if ($teams) {
                $table->enum('visibility', ['team', 'private'])->nullable();
            }
        });

        $max = 9007199254740990;
        SchemaChecks::strictCheck('chat_spaces', 'chat_space_shape', "length({row}encrypted_name) > 0 AND length({row}name_key_version) BETWEEN 1 AND 64 AND (({row}kind = 'channel' AND {row}channel_name_index IS NOT NULL AND length({row}channel_name_index) = 64) OR ({row}kind = 'private_group' AND {row}channel_name_index IS NULL)) AND {row}roster_version BETWEEN 1 AND {$max} AND {row}last_sequence BETWEEN 0 AND {$max}");
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_spaces');
    }
};
