<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_push_subscriptions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('session_binding', 64)->unique();
            $table->char('endpoint_hash', 64)->unique();
            $table->text('encrypted_subscription');
            $table->char('credential_proof', 64);
            $table->unsignedBigInteger('access_revision');
            $table->unsignedBigInteger('authentication_version');
            $table->char('vapid_key_hash', 64);
            $table->timestamp('expires_at')->index();
            $table->timestamps();
            $table->index(['user_id', 'expires_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('portal_push_subscriptions');
    }
};
