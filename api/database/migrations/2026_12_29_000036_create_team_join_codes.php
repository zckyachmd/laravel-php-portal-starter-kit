<?php

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }
        Schema::create('portal_team_join_codes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('team_id');
            $table->uuid('team_role_id');
            $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
            $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            $table->foreignId('issuer_user_id')->constrained('users')->restrictOnDelete();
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
        Schema::create('portal_team_join_redemptions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('join_code_id')->constrained('portal_team_join_codes')->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('generation');
            $table->timestamp('redeemed_at');
            $table->unique(['join_code_id', 'user_id']);
        });
        DB::table(config('permission.table_names.permissions'))->insertOrIgnore(['name' => 'teams.join_codes.manage', 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }
        // Do not discard issued offers, redemptions or an explicitly delegated permission.
        $permission = DB::table(config('permission.table_names.permissions'))->where('name', 'teams.join_codes.manage')->where('guard_name', 'web')->value('id');
        if (DB::table('portal_team_join_codes')->exists() || DB::table('portal_team_join_redemptions')->exists()
            || DB::table('team_role_permissions')->where('permission_key', 'team.join_codes.manage')->exists()
            || ($permission !== null && (DB::table(config('permission.table_names.role_has_permissions'))->where('permission_id', $permission)->exists() || DB::table(config('permission.table_names.model_has_permissions'))->where('permission_id', $permission)->exists()))) {
            throw new RuntimeException('Join-code history or grants require reviewed forward recovery.');
        }
        Schema::dropIfExists('portal_team_join_redemptions');
        Schema::dropIfExists('portal_team_join_codes');
        DB::table(config('permission.table_names.permissions'))->where('id', $permission)->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
};
