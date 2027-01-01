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

        Schema::create('mfa_rules', function (Blueprint $table) use ($mode): void {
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
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('mfa_rules');
    }
};
