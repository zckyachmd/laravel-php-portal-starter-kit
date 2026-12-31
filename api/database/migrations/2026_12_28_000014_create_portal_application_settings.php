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
        $name = config('app.name');
        if (! is_string($name) || trim($name) === '' || mb_strlen(trim($name)) > 100) {
            throw new RuntimeException('The application name must contain 1–100 characters.');
        }

        Schema::create('portal_application_settings', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->string('name', 100);
            $table->string('tagline', 160);
            $table->string('support_email', 255)->nullable();
            $table->string('default_locale', 8);
            $table->string('default_timezone', 64);
            $table->string('default_appearance', 16);
            $table->boolean('locale_locked');
            $table->boolean('timezone_locked');
            $table->unsignedBigInteger('version');
            $table->timestamp('updated_at');
        });
        Schema::create('portal_application_setting_changes', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_user_id');
            $table->json('previous_values');
            $table->json('values');
            $table->unsignedBigInteger('version')->unique();
            $table->timestamp('created_at');
        });
        // Null means no personal override; existing explicit values survive.
        Schema::table('user_preferences', function (Blueprint $table): void {
            $table->string('locale', 8)->nullable()->default(null)->change();
            $table->string('timezone', 64)->nullable()->default(null)->change();
            $table->string('appearance', 16)->nullable()->default(null)->change();
        });
        DB::table('portal_application_settings')->insert([
            'id' => 1,
            'name' => trim($name),
            'tagline' => 'Member workspace',
            'support_email' => null,
            'default_locale' => 'en',
            'default_timezone' => 'Asia/Jakarta',
            'default_appearance' => 'system',
            'locale_locked' => false,
            'timezone_locked' => false,
            'version' => 1,
            'updated_at' => now(),
        ]);
        $permissions = config('permission.table_names.permissions');
        foreach (['settings.application.view', 'settings.application.manage'] as $name) {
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
        throw new RuntimeException('Application settings require a reviewed forward-compatible recovery.');
    }
};
