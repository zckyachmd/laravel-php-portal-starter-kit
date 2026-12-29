<?php

use App\Modules\ModuleRegistry;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_navigation_settings', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->unsignedBigInteger('version');
            $table->json('navigation')->nullable();
            $table->timestamp('updated_at');
        });
        Schema::create('portal_navigation_changes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('actor_user_id');
            $table->unsignedBigInteger('version')->unique();
            $table->json('previous_navigation');
            $table->json('navigation');
            $table->timestamp('created_at');
        });
        DB::table('portal_navigation_settings')->insert(['id' => 1, 'version' => 1, 'navigation' => null, 'updated_at' => now()]);
        foreach ([ModuleRegistry::VIEW, ModuleRegistry::MANAGE] as $name) {
            DB::table(config('permission.table_names.permissions'))->insertOrIgnore([
                'name' => $name, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        throw new RuntimeException('Navigation settings and audit history require a reviewed forward-compatible recovery.');
    }
};
