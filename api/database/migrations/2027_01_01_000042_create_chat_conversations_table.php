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

        Schema::create('chat_conversations', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->enum('kind', $teams ? ['direct', 'channel'] : ['direct']);
            if ($teams) {
                $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
                $table->unique(['team_id', 'id'], 'chat_conversation_scope_unique');
                $table->uuid('created_by_membership_id');
                $table->foreign(['team_id', 'created_by_membership_id'], 'chat_conversation_creator_scope_fk')
                    ->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
                $table->uuid('direct_first_membership_id')->nullable();
                $table->uuid('direct_second_membership_id')->nullable();
                $table->foreign(['team_id', 'direct_first_membership_id'], 'chat_direct_first_membership_fk')
                    ->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
                $table->foreign(['team_id', 'direct_second_membership_id'], 'chat_direct_second_membership_fk')
                    ->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
                $table->unique(['team_id', 'direct_first_membership_id', 'direct_second_membership_id'], 'chat_direct_team_pair_unique');
                // Channel metadata may only be encrypted by a reviewed Chat key service.
                $table->text('encrypted_name')->nullable();
                $table->string('name_key_version', 64)->nullable();
                // Reserved opaque keyed index, never a plaintext name or unkeyed digest.
                $table->char('channel_name_index', 64)->nullable();
                $table->unique(['team_id', 'channel_name_index'], 'chat_channel_name_unique');
                $table->index(['team_id', 'kind', 'archived_at'], 'chat_team_conversation_lookup');
            } else {
                $table->foreignUuid('created_by_user_id')->constrained('users')->restrictOnDelete();
                $table->foreignUuid('direct_first_user_id')->constrained('users')->restrictOnDelete();
                $table->foreignUuid('direct_second_user_id')->constrained('users')->restrictOnDelete();
                $table->unique(['direct_first_user_id', 'direct_second_user_id'], 'chat_direct_app_pair_unique');
            }
            $table->unsignedBigInteger('version')->default(1);
            $table->unsignedBigInteger('last_sequence')->default(0);
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
        });

        $max = 9007199254740990;
        $pair = $teams ? 'membership_id' : 'user_id';
        $first = "{row}direct_first_{$pair}";
        $second = "{row}direct_second_{$pair}";
        $creator = $teams ? '{row}created_by_membership_id' : '{row}created_by_user_id';
        $direct = "{$first} IS NOT NULL AND {$second} IS NOT NULL"
            ." AND CAST({$first} AS TEXT) < CAST({$second} AS TEXT)"
            ." AND ({$creator} = {$first} OR {$creator} = {$second})";
        if ($teams) {
            $direct .= ' AND {row}encrypted_name IS NULL AND {row}name_key_version IS NULL AND {row}channel_name_index IS NULL';
            $channel = "{$first} IS NULL AND {$second} IS NULL"
                .' AND {row}encrypted_name IS NOT NULL AND length({row}encrypted_name) > 0'
                .' AND {row}name_key_version IS NOT NULL AND length({row}name_key_version) BETWEEN 1 AND 64'
                .' AND {row}channel_name_index IS NOT NULL AND length({row}channel_name_index) = 64';
        }
        $shape = "({row}kind = 'direct' AND {$direct})";
        if ($teams) {
            $shape .= " OR ({row}kind = 'channel' AND {$channel})";
        }
        SchemaChecks::strictCheck('chat_conversations', 'chat_conversation_shape', "({$shape}) AND {row}version BETWEEN 1 AND {$max} AND {row}last_sequence BETWEEN 0 AND {$max}");
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_conversations');
    }
};
