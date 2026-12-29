<?php

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::table('teams', function (Blueprint $table): void {
            $table->string('description', 500)->default('');
            $table->unsignedBigInteger('version')->default(1);
        });

        Schema::table('team_roles', function (Blueprint $table): void {
            $table->string('description', 500)->default('');
            $table->unsignedBigInteger('version')->default(1);
        });

        Schema::table('team_memberships', function (Blueprint $table): void {
            $table->index(['team_id', 'active', 'team_admin'], 'team_membership_effective_admin_lookup');
        });

        Schema::create('team_role_permissions', function (Blueprint $table): void {
            $table->uuid('team_id');
            $table->uuid('team_role_id');
            $table->string('permission_key', 120);
            $table->foreign(['team_id', 'team_role_id'], 'team_role_permission_scope_fk')
                ->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            $table->primary(['team_id', 'team_role_id', 'permission_key'], 'team_role_permission_primary');
        });

        Schema::create('team_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
            $table->foreignId('actor_user_id')->constrained('users')->restrictOnDelete();
            $table->unsignedBigInteger('version');
            $table->string('action', 64);
            $table->string('target_id', 64)->nullable();
            $table->json('details');
            $table->timestamp('created_at');
            $table->unique(['team_id', 'version']);
        });
    }

    public function down(): void
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }
        Schema::dropIfExists('team_events');
        Schema::dropIfExists('team_role_permissions');
        Schema::table('team_memberships', function (Blueprint $table): void {
            $table->dropIndex('team_membership_effective_admin_lookup');
        });
        Schema::table('team_roles', function (Blueprint $table): void {
            $table->dropColumn(['description', 'version']);
        });
        Schema::table('teams', function (Blueprint $table): void {
            $table->dropColumn(['description', 'version']);
        });
    }
};
