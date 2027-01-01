<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('username', 32)->unique();
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->rememberToken();
            $table->text('two_factor_secret')->nullable();
            $table->text('two_factor_recovery_codes')->nullable();
            $table->timestamp('two_factor_confirmed_at')->nullable();
            $table->unsignedSmallInteger('two_factor_recovery_code_total')->nullable();
            $table->string('two_factor_enrollment_owner', 64)->nullable();
            $table->timestamp('two_factor_enrollment_verified_at')->nullable();
            $table->unsignedBigInteger('auth_security_version')->default(0);
            $table->char('passkey_user_handle', 64)->unique();
            $table->boolean('passkey_factor_required')->default(false);
            $table->boolean('password_change_required')->default(false);
            $table->timestamp('password_changed_at')->nullable();
            $table->string('pending_email')->nullable();
            $table->string('pending_email_nonce', 64)->nullable();
            $table->timestamp('pending_email_expires_at')->nullable();
            $table->timestamp('profile_updated_at')->nullable();
            $table->timestamp('deactivated_at')->nullable()->index();
            $table->timestamp('last_sign_in_at')->nullable()->index();
            $table->unsignedBigInteger('access_revision')->default(1);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('users');
    }
};
