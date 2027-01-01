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
        $mode = ProductProfile::teamsMode();

        Schema::create('announcements', function (Blueprint $table) use ($mode): void {
            $table->uuid('id')->primary();
            $table->enum('scope_kind', $mode === TeamsMode::TeamWorkspace ? ['global', 'teams'] : ['global']);
            $table->enum('status', ['draft', 'published', 'archived'])->default('draft');
            $table->unsignedBigInteger('revision')->default(1);
            $table->unsignedInteger('publish_generation')->default(0);
            $table->unsignedBigInteger('publish_eligible_count')->default(0);
            $table->unsignedBigInteger('publish_inbox_count')->default(0);
            $table->string('title', 120);
            $table->text('body_markdown');
            $table->unsignedSmallInteger('expiry_days');
            $table->boolean('pinned')->default(false);
            $table->foreignUuid('created_by')->constrained('users')->restrictOnDelete();
            $table->foreignUuid('updated_by')->constrained('users')->restrictOnDelete();
            $table->unsignedBigInteger('published_revision')->nullable();
            $table->timestamp('published_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->unsignedBigInteger('archived_revision')->nullable();
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
            $table->unique(['id', 'publish_generation'], 'announcement_generation_unique');
            $table->index(['scope_kind', 'status', 'published_at']);
            $table->index(['status', 'expires_at']);
            $table->index(['status', 'archived_at']);

            $table->timestamp('pinned_until')->nullable();
            $table->boolean('notify_recipients')->default(false);
            $table->boolean('notify_email')->default(false);
            $table->string('schedule_state', 16)->nullable();
            $table->timestamp('schedule_scheduled_at')->nullable();
            $table->string('schedule_timezone', 64)->nullable();
            $table->uuid('schedule_workspace_team_id')->nullable();
            $table->unsignedBigInteger('schedule_actor_access_revision')->nullable();
            $table->unsignedBigInteger('schedule_policy_version')->nullable();
            $table->unsignedBigInteger('schedule_scheduled_revision')->nullable();
            $table->string('schedule_failure_code', 32)->nullable();
            $table->timestamp('schedule_created_at')->nullable();
            $table->timestamp('schedule_updated_at')->nullable();
            $table->foreignUuid('schedule_actor_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->index(['schedule_state', 'schedule_scheduled_at', 'id', 'schedule_scheduled_revision'], 'announcement_due_idx');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('announcements');
    }
};
