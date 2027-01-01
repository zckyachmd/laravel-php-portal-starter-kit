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

        Schema::create('team_join_redemptions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('join_code_id')->constrained('team_join_codes')->restrictOnDelete();
            $table->foreignUuid('user_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('generation');
            $table->timestamp('redeemed_at');
            $table->unique(['join_code_id', 'user_id']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');
        if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::dropIfExists('team_join_redemptions');
    }
};
