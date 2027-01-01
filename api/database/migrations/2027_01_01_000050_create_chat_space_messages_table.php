<?php

use App\Services\Installation\SchemaChecks;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('chat_space_messages', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('space_id');
            $table->uuid('author_participant_id');
            $table->unsignedBigInteger('author_epoch');
            $table->foreign(['space_id', 'author_participant_id'], 'chat_space_message_author_fk')->references(['space_id', 'id'])->on('chat_space_participants')->restrictOnDelete();
            $table->uuid('client_operation_id');
            $table->unique(['space_id', 'author_participant_id', 'client_operation_id'], 'chat_space_message_create_unique');
            $table->unsignedBigInteger('sequence');
            $table->unique(['space_id', 'sequence'], 'chat_space_message_sequence_unique');
            $table->unique(['space_id', 'id'], 'chat_space_message_scope_unique');
            $table->unique(['space_id', 'id', 'author_participant_id'], 'chat_space_message_author_unique');
            $table->unsignedBigInteger('version')->default(1);
            $table->enum('state', ['active', 'deleted']);
            $table->text('encrypted_body')->nullable();
            $table->string('body_key_version', 64)->nullable();
            $table->timestamp('edited_at')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamps();
            $table->index(['space_id', 'expires_at'], 'chat_space_message_expiry_lookup');
            $table->index(['author_participant_id', 'created_at'], 'chat_space_message_author_rate_lookup');
        });

        $max = 9007199254740990;
        SchemaChecks::strictCheck('chat_space_messages', 'chat_space_message_shape', "{row}author_epoch BETWEEN 1 AND {$max} AND {row}sequence BETWEEN 1 AND {$max} AND {row}version BETWEEN 1 AND {$max} AND {row}expires_at > {row}created_at AND ({row}edited_at IS NULL OR {row}edited_at >= {row}created_at) AND (({row}state = 'active' AND {row}encrypted_body IS NOT NULL AND length({row}encrypted_body) > 0 AND {row}body_key_version IS NOT NULL AND length({row}body_key_version) BETWEEN 1 AND 64 AND {row}deleted_at IS NULL) OR ({row}state = 'deleted' AND {row}encrypted_body IS NULL AND {row}body_key_version IS NULL AND {row}deleted_at IS NOT NULL AND {row}deleted_at >= {row}created_at))");
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_space_messages');
    }
};
