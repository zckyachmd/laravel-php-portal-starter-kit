<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_authentication_settings', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->boolean('force_mfa');
            $table->unsignedBigInteger('version');
            $table->timestamp('updated_at');
        });
        Schema::create('portal_authentication_setting_changes', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_user_id');
            $table->boolean('previous_force_mfa');
            $table->boolean('force_mfa');
            $table->unsignedBigInteger('version')->unique();
            $table->timestamp('created_at');
        });

        DB::table('portal_authentication_settings')->insert([
            'id' => 1,
            'force_mfa' => config('portal.mfa_required', false) !== false,
            'version' => 1,
            'updated_at' => now(),
        ]);

        $permissions = config('permission.table_names.permissions');
        foreach (['settings.authentication.view', 'settings.authentication.manage'] as $name) {
            DB::table($permissions)->insertOrIgnore([
                'name' => $name,
                'guard_name' => 'web',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        // An operational rollback may not erase policy history or revive an old deployment default.
        throw new RuntimeException('Authentication settings require a reviewed forward-compatible recovery.');
    }
};
