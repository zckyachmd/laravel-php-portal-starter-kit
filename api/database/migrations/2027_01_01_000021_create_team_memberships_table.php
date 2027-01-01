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

        Schema::create('team_memberships', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
            $table->foreignUuid('user_id')->constrained('users')->restrictOnDelete();
            $table->boolean('active')->default(true);
            $table->boolean('team_admin')->default(false);
            $table->unique(['team_id', 'user_id']);
            $table->unique(['team_id', 'id']);
            $table->timestamps();

            $table->index(['team_id', 'active', 'team_admin'], 'team_membership_effective_admin_lookup');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('team_memberships');
    }
};
