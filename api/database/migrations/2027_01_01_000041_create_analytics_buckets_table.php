<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('analytics_buckets', function (Blueprint $table): void {
            $table->timestamp('bucket_start');
            $table->string('scope_key', 36);
            $table->string('module', 32);
            $table->string('operation', 64);
            $table->unsignedInteger('duration_ms');
            $table->string('result', 16);
            $table->unsignedBigInteger('requests')->default(1);
            $table->timestamp('updated_at');
            $table->unique(['bucket_start', 'scope_key', 'module', 'operation', 'duration_ms', 'result'], 'ops_analytics_bucket');
            $table->index(['scope_key', 'bucket_start', 'module'], 'ops_analytics_scope');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('analytics_buckets');
    }
};
