<?php

use App\Services\Installation\SchemaChecks;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('chat_conversation_message_operations', function (Blueprint $table): void {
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
                ->references(['conversation_id', 'id', 'author_participant_id'])->on('chat_conversation_messages')->cascadeOnDelete();
        });

        $max = 9007199254740990;
        SchemaChecks::strictCheck('chat_conversation_message_operations', 'chat_operation_shape', "{row}author_epoch BETWEEN 1 AND {$max} AND {row}result_version BETWEEN 1 AND {$max} AND {row}expires_at > {row}created_at AND length({row}encrypted_fingerprint) > 0 AND length({row}fingerprint_key_version) BETWEEN 1 AND 64 AND (({row}action = 'create' AND {row}expected_version = 0 AND {row}result_version = 1) OR ({row}action IN ('edit', 'delete') AND {row}expected_version BETWEEN 1 AND {$max} AND {row}result_version = {row}expected_version + 1))");
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('chat_conversation_message_operations');
    }
};
