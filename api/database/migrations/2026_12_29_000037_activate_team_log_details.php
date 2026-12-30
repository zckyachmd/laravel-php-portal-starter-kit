<?php

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    private const KEYS = ['teams.activity.detail', 'teams.audit.detail'];

    public function up(): void
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }
        foreach (self::KEYS as $key) {
            DB::table(config('permission.table_names.permissions'))->insertOrIgnore(['name' => $key, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return;
        }
        $permissions = DB::table(config('permission.table_names.permissions'))->whereIn('name', self::KEYS)->where('guard_name', 'web');
        $ids = (clone $permissions)->pluck('id');
        if (DB::table('team_role_permissions')->whereIn('permission_key', ['team.activity.detail', 'team.audit.detail'])->exists()
            || DB::table(config('permission.table_names.role_has_permissions'))->whereIn('permission_id', $ids)->exists()
            || DB::table(config('permission.table_names.model_has_permissions'))->whereIn('permission_id', $ids)->exists()) {
            throw new RuntimeException('Team log detail grants require reviewed forward recovery.');
        }
        $permissions->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
};
