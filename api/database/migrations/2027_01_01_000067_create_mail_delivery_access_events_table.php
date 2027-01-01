<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mail_delivery_access_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('delivery_id');
            $table->uuid('recipient_id')->nullable();
            $table->uuid('actor_user_id');
            $table->string('action', 24);
            $table->text('encrypted_reason');
            $table->timestamp('created_at');
            $table->index(['delivery_id', 'created_at']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('mail_delivery_access_events');
    }
};
