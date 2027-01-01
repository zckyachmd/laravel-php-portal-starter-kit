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

        Schema::create('team_role_assignments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('team_id');
            $table->uuid('membership_id');
            $table->uuid('team_role_id');
            $table->foreign(['team_id', 'membership_id'])->references(['team_id', 'id'])->on('team_memberships')->restrictOnDelete();
            $table->foreign(['team_id', 'team_role_id'])->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            $table->unique(['team_id', 'membership_id', 'team_role_id'], 'team_role_assignment_unique');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('team_role_assignments');
    }
};
