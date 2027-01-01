<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('announcement_schedule_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('announcement_id')->constrained('announcements')->cascadeOnDelete();
            $table->uuid('actor_user_id');
            $table->uuid('workspace_team_id')->nullable();
            $table->unsignedBigInteger('revision');
            $table->string('action', 16);
            $table->timestamp('scheduled_at');
            $table->timestamp('created_at');
            $table->index(['announcement_id', 'created_at']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('announcement_schedule_events');
    }
};
