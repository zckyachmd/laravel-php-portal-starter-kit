<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->timestamp('deactivated_at')->nullable()->index();
            $table->timestamp('last_sign_in_at')->nullable()->index();
            $table->unsignedBigInteger('access_revision')->default(1);
        });
        Schema::create('user_admin_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('actor_user_id');
            $table->unsignedBigInteger('target_user_id');
            $table->string('event', 64);
            $table->string('reason', 500);
            $table->timestamp('created_at');
            $table->index(['target_user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('User administration history requires a reviewed forward-compatible recovery.');
    }
};
