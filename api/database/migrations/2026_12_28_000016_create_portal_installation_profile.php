<?php

use App\Installation\InstallationProfileInstaller;
use App\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        app(InstallationProfileInstaller::class)->install(ProductProfile::TEAMS_MODE);
    }

    public function down(): void
    {
        throw new RuntimeException('Changing the installation profile requires a reviewed product migration.');
    }
};
