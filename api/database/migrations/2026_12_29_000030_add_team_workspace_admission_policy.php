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
            $table->boolean('access_requests_open')->default(false);
        });
        Schema::table('portal_invitations', fn (Blueprint $table) => $table->boolean('issuer_workspace')->default(false));
    }

    public function down(): void
    {
        throw new RuntimeException('Team Workspace admission and invitation authority require reviewed forward-compatible recovery.');
    }
};
