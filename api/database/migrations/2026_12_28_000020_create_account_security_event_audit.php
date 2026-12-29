<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_security_event_audit', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('actor_user_id');
            $table->string('event', 64);
            $table->timestamp('created_at');
            $table->index(['actor_user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Account security audit history requires a reviewed forward-compatible recovery.');
    }
};
