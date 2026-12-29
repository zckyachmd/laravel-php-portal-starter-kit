<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('password_change_required')->default(false);
            $table->timestamp('password_changed_at')->nullable();
        });
        Schema::table('portal_authentication_settings', function (Blueprint $table): void {
            $table->unsignedSmallInteger('password_expiry_days')->nullable();
        });
        $days = config('auth.password_lifecycle.expiry_days');
        if (is_int($days) && $days >= 1 && $days <= 36500) {
            DB::table('portal_authentication_settings')->where('id', 1)->update(['password_expiry_days' => $days]);
        }
    }

    public function down(): void
    {
        // Dropping this policy could silently bypass already-required changes
        // or discard real credential-change history.
        throw new RuntimeException('Password lifecycle requires a reviewed forward-compatible recovery.');
    }
};
