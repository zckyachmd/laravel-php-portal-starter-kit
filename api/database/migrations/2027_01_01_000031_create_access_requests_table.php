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
        $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;

        Schema::create('access_requests', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained('users')->restrictOnDelete();
            $table->foreignUuid('pending_user_id')->nullable()->unique()->constrained('users')->restrictOnDelete();
            $table->string('scope', 8);
            $table->uuid('team_id')->nullable();
            $table->foreignId('app_role_id')->nullable()->constrained('roles')->restrictOnDelete();
            $table->uuid('team_role_id')->nullable();
            if ($teams) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
                $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            }
            $table->foreignUuid('reviewed_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('state', 12)->default('pending');
            $table->text('request_reason')->nullable();
            $table->text('review_reason')->nullable();
            $table->unsignedBigInteger('version')->default(1);
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['scope', 'team_id', 'state', 'created_at'], 'access_request_queue');
            $table->index(['user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('access_requests');
    }
};
