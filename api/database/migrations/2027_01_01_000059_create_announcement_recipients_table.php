<?php

use App\Services\Installation\SchemaChecks;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('announcement_recipients', function (Blueprint $table): void {
            $table->uuid('announcement_id');
            $table->unsignedInteger('publish_generation');
            $table->foreign(['announcement_id', 'publish_generation'], 'announcement_recipient_generation_fk')->references(['id', 'publish_generation'])->on('announcements')->cascadeOnDelete();
            $table->foreignUuid('user_id')->constrained('users')->cascadeOnDelete();
            $table->timestamp('recorded_at')->nullable();
            $table->boolean('snapshot')->default(true);
            $table->timestamp('first_read_at')->nullable();
            $table->unique(['announcement_id', 'publish_generation', 'user_id', 'snapshot'], 'announcement_snapshot_unique');
            $table->index(['announcement_id', 'publish_generation', 'first_read_at', 'user_id'], 'announcement_reader_page_idx');
            $table->boolean('inbox_created')->default(false);
            $table->enum('push_state', ['pending', 'queued', 'processing', 'accepted', 'failed', 'skipped', 'unknown'])->default('skipped');
            $table->timestamp('push_updated_at')->nullable();
            $table->primary(['announcement_id', 'publish_generation', 'user_id'], 'announcement_recipient_pk');
            $table->index(['user_id', 'recorded_at']);
        });

        SchemaChecks::shapeCheck('announcement_recipients', <<<'SQL'
            ({row}snapshot AND {row}recorded_at IS NOT NULL)
            OR (NOT {row}snapshot AND {row}recorded_at IS NULL AND {row}first_read_at IS NOT NULL
                AND NOT {row}inbox_created AND {row}push_state = 'skipped' AND {row}push_updated_at IS NULL)
            SQL);
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('announcement_recipients');
    }
};
