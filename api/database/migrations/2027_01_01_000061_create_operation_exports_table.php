<?php

use App\Services\Installation\SchemaChecks;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('operation_exports', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('actor_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('workspace_team_id')->nullable();
            $table->string('scope_key', 36);
            $table->string('projection', 16);
            $table->string('state', 16);
            $table->text('encrypted_filters');
            $table->text('encrypted_csv')->nullable();
            $table->unsignedInteger('row_count')->nullable();
            $table->timestamp('expires_at');
            $table->timestamps();
            $table->index(['actor_user_id', 'expires_at']);
            $table->index(['expires_at', 'state']);

            $table->string('format', 4)->default('csv');
            $table->string('filename', 96)->nullable();
            $table->text('encrypted_xlsx')->nullable();
            $table->uuid('announcement_id')->nullable();
            $table->unsignedInteger('publish_generation')->nullable();
            $table->unsignedBigInteger('actor_access_revision')->nullable();
            $table->foreign(['announcement_id', 'publish_generation'], 'announcement_export_generation_fk')
                ->references(['id', 'publish_generation'])->on('announcements')->cascadeOnDelete();
            $table->index(['announcement_id', 'publish_generation'], 'operation_export_generation_idx');
        });
        SchemaChecks::shapeCheck('operation_exports', <<<'SQL'
            ({row}projection = 'news-readers' AND {row}announcement_id IS NOT NULL
                AND {row}publish_generation IS NOT NULL AND {row}actor_access_revision IS NOT NULL)
            OR ({row}projection <> 'news-readers' AND {row}announcement_id IS NULL
                AND {row}publish_generation IS NULL AND {row}actor_access_revision IS NULL)
            SQL);
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('operation_exports');
    }
};
