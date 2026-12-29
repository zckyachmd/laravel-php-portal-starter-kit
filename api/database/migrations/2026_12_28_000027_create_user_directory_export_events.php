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
        Schema::create('user_directory_export_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('actor_user_id');
            $table->string('event', 64);
            $table->unsignedSmallInteger('row_count');
            $table->timestamp('created_at');
            $table->index(['actor_user_id', 'created_at']);
        });
        DB::table('permissions')->insertOrIgnore(['name' => 'users.export', 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        throw new RuntimeException('Directory export history requires a reviewed forward-compatible recovery.');
    }
};
