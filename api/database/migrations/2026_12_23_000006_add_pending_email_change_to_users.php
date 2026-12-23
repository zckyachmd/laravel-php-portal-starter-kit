<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('pending_email')->nullable();
            $table->string('pending_email_nonce', 64)->nullable();
            $table->timestamp('pending_email_expires_at')->nullable();
            $table->timestamp('profile_updated_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['pending_email', 'pending_email_nonce', 'pending_email_expires_at', 'profile_updated_at']);
        });
    }
};
