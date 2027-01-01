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

        Schema::create('team_roles', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
            $table->string('name');
            $table->boolean('active')->default(true);
            $table->unique(['team_id', 'name']);
            $table->unique(['team_id', 'id']);
            $table->timestamps();

            $table->string('description', 500)->default('');
            $table->unsignedBigInteger('version')->default(1);
            $table->unsignedBigInteger('definition_version')->default(1);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('team_roles');
    }
};
