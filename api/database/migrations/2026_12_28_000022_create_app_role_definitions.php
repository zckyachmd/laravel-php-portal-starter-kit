<?php

use App\Access\PermissionCatalog;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_access_mutation_lock', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->unsignedBigInteger('sequence');
        });
        DB::table('portal_access_mutation_lock')->insert(['id' => 1, 'sequence' => 0]);
        Schema::create('app_role_definitions', function (Blueprint $table): void {
            $table->foreignId('role_id')->primary()->constrained('roles')->restrictOnDelete();
            $table->string('name_key')->unique();
            $table->text('description')->nullable();
            $table->string('system_kind', 40)->nullable()->unique();
            $table->timestamp('archived_at')->nullable();
            $table->unsignedBigInteger('version');
        });
        Schema::create('app_role_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('actor_user_id')->nullable();
            $table->string('actor_kind', 24)->default('account');
            $table->unsignedBigInteger('role_id');
            $table->string('event', 64);
            $table->json('previous')->nullable();
            $table->json('current');
            $table->unsignedBigInteger('version');
            $table->timestamp('created_at');
            $table->index(['role_id', 'created_at']);
        });
        DB::table('roles')->where('guard_name', 'web')->orderBy('id')->chunkById(100, function ($roles): void {
            foreach ($roles as $role) {
                DB::table('app_role_definitions')->insert(['role_id' => $role->id, 'name_key' => Str::lower(trim($role->name)), 'version' => 1]);
            }
        });
        foreach (array_keys(PermissionCatalog::availableGlobal()) as $name) {
            DB::table('permissions')->insertOrIgnore(['name' => $name, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        throw new RuntimeException('Role definitions and access history require a reviewed forward-compatible recovery.');
    }
};
