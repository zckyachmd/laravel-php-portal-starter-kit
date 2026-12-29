<?php

use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace;
        Schema::table('portal_authentication_settings', function (Blueprint $table): void {
            $table->unsignedBigInteger('invitation_epoch')->default(1);
        });
        Schema::table('portal_access_setting_changes', function (Blueprint $table): void {
            $table->boolean('previous_invitation_enabled')->nullable();
            $table->boolean('invitation_enabled')->nullable();
        });
        Schema::create('portal_invitations', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->string('scope', 8);
            $table->uuid('team_id')->nullable();
            $table->foreignId('app_role_id')->nullable()->constrained('roles')->restrictOnDelete();
            $table->uuid('team_role_id')->nullable();
            if ($teams) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
                $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            }
            $table->foreignId('issuer_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('recipient_user_id')->constrained('users')->restrictOnDelete();
            $table->string('recipient_email', 255);
            $table->string('token_digest', 64)->unique();
            $table->string('state', 12)->default('pending');
            $table->string('delivery_method', 24);
            $table->string('delivery_state', 16);
            $table->unsignedBigInteger('invitation_epoch');
            $table->unsignedBigInteger('version')->default(1);
            $table->unsignedBigInteger('generation')->default(1);
            $table->unsignedBigInteger('role_version');
            $table->unsignedInteger('delivery_attempts')->default(0);
            $table->timestamp('sent_at')->nullable();
            $table->string('resolution_reason', 500)->nullable();
            $table->timestamp('expires_at');
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['scope', 'team_id', 'created_at']);
            $table->index(['recipient_email', 'state']);
            $table->index(['recipient_user_id', 'state']);
        });
        Schema::create('portal_access_requests', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('pending_user_id')->nullable()->unique()->constrained('users')->restrictOnDelete();
            $table->string('scope', 8);
            $table->uuid('team_id')->nullable();
            $table->foreignId('app_role_id')->nullable()->constrained('roles')->restrictOnDelete();
            $table->uuid('team_role_id')->nullable();
            if ($teams) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
                $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            }
            $table->foreignId('reviewed_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('state', 12)->default('pending');
            $table->text('request_reason')->nullable();
            $table->text('review_reason')->nullable();
            $table->unsignedBigInteger('version')->default(1);
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['scope', 'team_id', 'state', 'created_at'], 'portal_access_request_queue');
            $table->index(['user_id', 'created_at']);
        });
        Schema::create('portal_admission_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('resource', 16);
            $table->uuid('resource_id');
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('action', 32);
            $table->unsignedBigInteger('version');
            $table->timestamp('created_at');
            $table->index(['resource', 'resource_id', 'created_at']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Access admission history requires a reviewed forward-compatible recovery.');
    }
};
