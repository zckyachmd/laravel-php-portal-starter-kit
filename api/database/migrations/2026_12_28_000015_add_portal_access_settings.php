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
        Schema::table('portal_authentication_settings', function (Blueprint $table): void {
            $table->boolean('registration_enabled')->default(true);
            $table->boolean('forgot_password_enabled')->default(true);
            $table->boolean('reset_email_enabled')->default(true);
            $table->boolean('invitation_enabled')->default(true);
            $table->unsignedBigInteger('recovery_epoch')->default(1);
        });
        DB::table('portal_authentication_settings')->where('id', 1)->update([
            'registration_enabled' => config('portal.registration_enabled') === true,
            'forgot_password_enabled' => config('portal.forgot_password_enabled') === true,
            'reset_email_enabled' => config('portal.reset_email_enabled') === true,
            'invitation_enabled' => config('portal.invitation_enabled') === true,
        ]);
        Schema::create('portal_access_setting_changes', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_user_id');
            $table->boolean('previous_registration_enabled');
            $table->boolean('registration_enabled');
            $table->boolean('previous_forgot_password_enabled');
            $table->boolean('forgot_password_enabled');
            $table->boolean('previous_reset_email_enabled');
            $table->boolean('reset_email_enabled');
            $table->unsignedBigInteger('version')->unique();
            $table->timestamp('created_at');
        });

        foreach (['settings.access.view', 'settings.access.manage'] as $name) {
            DB::table(config('permission.table_names.permissions'))->insertOrIgnore([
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
        throw new RuntimeException('Access settings require a reviewed forward-compatible recovery.');
    }
};
