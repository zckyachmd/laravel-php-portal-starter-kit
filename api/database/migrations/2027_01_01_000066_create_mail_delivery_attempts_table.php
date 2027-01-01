<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mail_delivery_attempts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('delivery_id')->constrained('mail_deliveries')->cascadeOnDelete();
            $table->unsignedInteger('number');
            $table->string('state', 24);
            $table->timestamp('started_at');
            $table->timestamp('finished_at')->nullable();
            $table->string('failure_code', 32)->nullable();
            $table->unique(['delivery_id', 'number']);
            $table->index(['state', 'started_at']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('mail_delivery_attempts');
    }
};
