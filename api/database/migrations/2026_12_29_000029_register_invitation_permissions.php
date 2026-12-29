<?php

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        $mode = app(InstallationProfile::class)->verifyMarker();
        // Invitations were previously unavailable. Do not reinterpret any legacy offers.
        throw_if(DB::table('portal_invitations')->exists(), RuntimeException::class, 'Existing invitations require a reviewed revision migration.');
        Schema::table('app_role_definitions', fn (Blueprint $table) => $table->unsignedBigInteger('definition_version')->default(1));
        $keys = ['users.invitations.manage'];
        if ($mode === TeamsMode::TeamWorkspace) {
            Schema::table('team_roles', fn (Blueprint $table) => $table->unsignedBigInteger('definition_version')->default(1));
            $keys[] = 'teams.invitations.manage';
        }
        foreach ($keys as $key) {
            DB::table('permissions')->insertOrIgnore(['name' => $key, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        throw new RuntimeException('Invitation permissions require reviewed forward-compatible recovery.');
    }
};
