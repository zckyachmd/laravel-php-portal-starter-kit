<?php

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $teams = app(InstallationProfile::class)->verify() === TeamsMode::TeamWorkspace;
            $this->createCoreSchema($teams);
            $defaults = [
                'enabled' => false,
                'dm_enabled' => true,
                'team_channels_enabled' => $teams,
                'recipient_policy' => 'all_eligible',
                'message_max_characters' => 4000,
                'account_messages_per_minute' => 30,
                'conversation_messages_per_minute' => 20,
                'channel_max_participants' => 100,
                'team_max_channels' => 50,
                'message_max_mentions' => 10,
                'edit_window_minutes' => 15,
                'author_delete_enabled' => true,
                'markdown_enabled' => true,
                'links_enabled' => false,
                'retention_days' => 90,
                'push_allowed' => false,
                'email_allowed' => false,
                'notification_category' => 'dm_mentions',
                'oversight_enabled' => false,
            ];
            $repository = SettingsRepositoryFactory::create();
            foreach ($defaults as $name => $value) {
                $repository->createProperty('chat', $name, $value);
            }
            DB::table('portal_settings_revisions')->insert([
                'domain' => 'chat',
                'version' => 1,
                'recovery_epoch' => 1,
                'invitation_epoch' => 1,
                'updated_at' => now(),
            ]);
        });
    }

    /**
     * Inert core schema only. No routes, content writer, key material, delivery
     * intents or oversight grants exist in this release candidate.
     */
    private function createCoreSchema(bool $teams): void
    {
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
                $table->foreignId('created_by_user_id')->constrained('users')->restrictOnDelete();
                $table->foreignId('direct_first_user_id')->constrained('users')->restrictOnDelete();
                $table->foreignId('direct_second_user_id')->constrained('users')->restrictOnDelete();
                $table->unique(['direct_first_user_id', 'direct_second_user_id'], 'chat_direct_app_pair_unique');
            }
            $table->unsignedBigInteger('version')->default(1);
            $table->unsignedBigInteger('last_sequence')->default(0);
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
        });

        Schema::create('chat_participants', function (Blueprint $table) use ($teams): void {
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
                $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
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

        Schema::create('chat_messages', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('conversation_id');
            $table->uuid('author_participant_id');
            $table->unsignedBigInteger('author_epoch');
            $table->foreign(['conversation_id', 'author_participant_id'], 'chat_message_author_scope_fk')
                ->references(['conversation_id', 'id'])->on('chat_participants')->restrictOnDelete();
            $table->uuid('client_operation_id');
            $table->unique(['conversation_id', 'author_participant_id', 'client_operation_id'], 'chat_message_operation_unique');
            $table->unsignedBigInteger('sequence');
            $table->unique(['conversation_id', 'sequence'], 'chat_message_sequence_unique');
            $table->unique(['conversation_id', 'id'], 'chat_message_conversation_unique');
            $table->unique(['conversation_id', 'id', 'author_participant_id'], 'chat_message_author_identity_unique');
            $table->unsignedBigInteger('version')->default(1);
            $table->enum('state', ['active', 'deleted']);
            // Current encrypted envelope only; no plaintext or historical version column.
            $table->text('encrypted_body')->nullable();
            $table->string('body_key_version', 64)->nullable();
            $table->timestamp('edited_at')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamps();
            $table->index(['conversation_id', 'expires_at'], 'chat_message_expiry_lookup');
            $table->index(['author_participant_id', 'created_at'], 'chat_message_author_rate_lookup');
        });

        Schema::create('chat_message_operations', function (Blueprint $table): void {
            $table->uuid('conversation_id');
            $table->uuid('message_id');
            $table->uuid('author_participant_id');
            $table->unsignedBigInteger('author_epoch');
            $table->uuid('client_operation_id');
            $table->enum('action', ['create', 'edit', 'delete']);
            $table->unsignedBigInteger('expected_version');
            $table->unsignedBigInteger('result_version');
            // Authenticated encrypted digest only; never a duplicate or historical plaintext body.
            $table->text('encrypted_fingerprint');
            $table->string('fingerprint_key_version', 64);
            $table->timestamp('created_at');
            $table->timestamp('expires_at')->index();
            $table->primary(['conversation_id', 'author_participant_id', 'client_operation_id'], 'chat_operation_unique');
            $table->unique(['message_id', 'result_version'], 'chat_operation_result_unique');
            $table->foreign(['conversation_id', 'message_id', 'author_participant_id'], 'chat_operation_message_author_fk')
                ->references(['conversation_id', 'id', 'author_participant_id'])->on('chat_messages')->cascadeOnDelete();
        });

        Schema::create('chat_mentions', function (Blueprint $table): void {
            $table->uuid('conversation_id');
            $table->uuid('message_id');
            $table->uuid('participant_id');
            $table->unsignedBigInteger('participant_epoch');
            $table->foreign(['conversation_id', 'message_id'], 'chat_mention_message_scope_fk')
                ->references(['conversation_id', 'id'])->on('chat_messages')->restrictOnDelete();
            $table->foreign(['conversation_id', 'participant_id'], 'chat_mention_participant_scope_fk')
                ->references(['conversation_id', 'id'])->on('chat_participants')->restrictOnDelete();
            $table->primary(['message_id', 'participant_id'], 'chat_mention_unique');
            $table->index(['participant_id', 'conversation_id'], 'chat_mention_participant_lookup');
        });
        $this->constrainCoreSchema($teams);
    }

    private function constrainCoreSchema(bool $teams): void
    {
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
        $this->check('chat_conversations', 'chat_conversation_shape', "({$shape}) AND {row}version BETWEEN 1 AND {$max} AND {row}last_sequence BETWEEN 0 AND {$max}");
        $this->check('chat_participants', 'chat_participant_generations', "{row}admitted_access_revision BETWEEN 1 AND {$max} AND {row}admitted_auth_policy_version BETWEEN 1 AND {$max} AND {row}admitted_chat_policy_version BETWEEN 1 AND {$max} AND {row}admitted_security_version BETWEEN 0 AND {$max}");
        $this->check('chat_participants', 'chat_participant_window', "{row}epoch BETWEEN 1 AND {$max} AND {row}joined_after_sequence BETWEEN 0 AND {$max} AND {row}last_read_sequence BETWEEN {row}joined_after_sequence AND {$max} AND ({row}left_at IS NULL OR {row}left_at >= {row}joined_at)");
        $this->check('chat_messages', 'chat_message_shape', "{row}author_epoch BETWEEN 1 AND {$max} AND {row}sequence BETWEEN 1 AND {$max} AND {row}version BETWEEN 1 AND {$max} AND {row}expires_at > {row}created_at AND ({row}edited_at IS NULL OR {row}edited_at >= {row}created_at) AND (({row}state = 'active' AND {row}encrypted_body IS NOT NULL AND length({row}encrypted_body) > 0 AND {row}body_key_version IS NOT NULL AND length({row}body_key_version) BETWEEN 1 AND 64 AND {row}deleted_at IS NULL) OR ({row}state = 'deleted' AND {row}encrypted_body IS NULL AND {row}body_key_version IS NULL AND {row}deleted_at IS NOT NULL AND {row}deleted_at >= {row}created_at))");
        $this->check('chat_message_operations', 'chat_operation_shape', "{row}author_epoch BETWEEN 1 AND {$max} AND {row}result_version BETWEEN 1 AND {$max} AND {row}expires_at > {row}created_at AND length({row}encrypted_fingerprint) > 0 AND length({row}fingerprint_key_version) BETWEEN 1 AND 64 AND (({row}action = 'create' AND {row}expected_version = 0 AND {row}result_version = 1) OR ({row}action IN ('edit', 'delete') AND {row}expected_version BETWEEN 1 AND {$max} AND {row}result_version = {row}expected_version + 1))");
        $this->check('chat_mentions', 'chat_mention_epoch', "{row}participant_epoch BETWEEN 1 AND {$max}");
    }

    /**
     * Laravel's Blueprint has no portable table-check API. PostgreSQL accepts
     * ALTER TABLE CHECK; SQLite requires equivalent row checks at write time.
     * These identifiers and predicates are migration-owned constants only.
     */
    private function check(string $table, string $name, string $predicate): void
    {
        $driver = DB::connection()->getDriverName();
        if ($driver === 'pgsql') {
            $expression = str_replace('{row}', '', $predicate);
            DB::statement("ALTER TABLE {$table} ADD CONSTRAINT {$name} CHECK (({$expression}) IS TRUE)");
        } elseif ($driver === 'sqlite') {
            $expression = str_replace('{row}', 'NEW.', $predicate);
            foreach (['INSERT', 'UPDATE'] as $operation) {
                $trigger = $name.'_'.strtolower($operation);
                DB::unprepared("CREATE TRIGGER {$trigger} BEFORE {$operation} ON {$table} FOR EACH ROW WHEN NOT COALESCE(({$expression}), 0) BEGIN SELECT RAISE(ABORT, '{$name}'); END");
            }
        } else {
            throw new RuntimeException('Chat foundation requires a verified database constraint implementation.');
        }
    }

    public function down(): void
    {
        throw new RuntimeException('Chat policy and content history require a reviewed forward-compatible recovery.');
    }
};
