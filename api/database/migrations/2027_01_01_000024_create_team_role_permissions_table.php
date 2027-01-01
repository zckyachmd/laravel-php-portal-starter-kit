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

        Schema::create('team_role_permissions', function (Blueprint $table): void {
            $table->uuid('team_id');
            $table->uuid('team_role_id');
            $table->string('permission_key', 120);
            $table->foreign(['team_id', 'team_role_id'], 'team_role_permission_scope_fk')
                ->references(['team_id', 'id'])->on('team_roles')->restrictOnDelete();
            $table->primary(['team_id', 'team_role_id', 'permission_key'], 'team_role_permission_primary');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('team_role_permissions');
    }
};
