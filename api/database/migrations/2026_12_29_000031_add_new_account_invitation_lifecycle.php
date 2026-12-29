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
        Schema::table('portal_invitations', function (Blueprint $table): void {
            $table->unsignedBigInteger('recipient_user_id')->nullable()->change();
            $table->string('recipient_kind', 16)->default('registered');
        });
        DB::table('permissions')->insertOrIgnore([
            'name' => 'users.invitations.provision', 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now(),
        ]);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        throw new RuntimeException('New-account invitation history requires reviewed forward-compatible recovery.');
    }
};
