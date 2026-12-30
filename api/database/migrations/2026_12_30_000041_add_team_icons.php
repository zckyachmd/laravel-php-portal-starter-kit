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
            $table->string('icon', 100)->nullable();
        });
    }

    public function down(): void
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }

        Schema::table('teams', function (Blueprint $table): void {
            $table->dropColumn('icon');
        });
    }
};
