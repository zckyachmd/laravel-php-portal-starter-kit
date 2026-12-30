<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        DB::table(config('permission.table_names.permissions'))->insertOrIgnore(['name' => 'users.security.recover', 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        $permission = DB::table(config('permission.table_names.permissions'))->where('name', 'users.security.recover')->where('guard_name', 'web');
        $ids = (clone $permission)->pluck('id');
        if (DB::table(config('permission.table_names.role_has_permissions'))->whereIn('permission_id', $ids)->exists()
            || DB::table(config('permission.table_names.model_has_permissions'))->whereIn('permission_id', $ids)->exists()) {
            throw new RuntimeException('Security recovery grants require reviewed forward recovery.');
        }
        $permission->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
};
