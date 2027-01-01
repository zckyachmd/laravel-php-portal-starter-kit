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
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::create('team_join_codes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('team_id');
            $table->uuid('team_role_id');
            $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
            $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            $table->foreignUuid('issuer_user_id')->constrained('users')->restrictOnDelete();
            $table->boolean('issuer_workspace');
            $table->unsignedBigInteger('issuer_revision');
            $table->unsignedBigInteger('role_definition_version');
            $table->unsignedBigInteger('invitation_epoch');
            $table->string('name', 100);
            $table->json('eligibility');
            $table->string('token_digest', 64)->unique();
            $table->unsignedBigInteger('generation')->default(1);
            $table->unsignedBigInteger('version')->default(1);
            $table->unsignedSmallInteger('join_limit');
            $table->unsignedSmallInteger('used_count')->default(0);
            $table->timestamp('expires_at');
            $table->timestamp('revoked_at')->nullable();
            $table->string('revocation_reason', 500)->nullable();
            $table->timestamp('invalidated_at')->nullable();
            $table->timestamps();
            $table->index(['team_id', 'expires_at', 'id']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('team_join_codes');
    }
};
