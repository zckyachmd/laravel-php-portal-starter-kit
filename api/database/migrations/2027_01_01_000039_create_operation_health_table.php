<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('operation_health', function (Blueprint $table): void {
            $table->string('service', 16)->primary();
            $table->string('status', 16)->default('unavailable');
            $table->uuid('probe_id')->nullable();
            $table->string('probe_key', 64)->nullable();
            $table->timestamp('requested_at')->nullable();
            $table->timestamp('checked_at')->nullable();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('operation_health');
    }
};
