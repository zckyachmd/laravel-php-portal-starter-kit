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
        $mode = app(InstallationProfile::class)->verify();
        Schema::create('portal_mfa_rules', function (Blueprint $table) use ($mode): void {
            $table->uuid('id')->primary();
            $table->string('kind', 24);
            $table->string('target_key', 128)->unique();
            $table->foreignId('app_role_id')->nullable()->constrained(config('permission.table_names.roles'))->restrictOnDelete();
            $table->uuid('team_id')->nullable();
            $table->uuid('team_role_id')->nullable();
            if ($mode === TeamsMode::TeamWorkspace) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
                $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            }
            $table->timestamps();
        });
        Schema::create('portal_mfa_rule_changes', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_user_id');
            $table->json('previous_rules');
            $table->json('rules');
            $table->unsignedBigInteger('version')->unique();
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        throw new RuntimeException('MFA targeting requires a reviewed forward-compatible recovery.');
    }
};
