<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_notices', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('type', 64);
            $table->timestamp('created_at');
            $table->timestamp('read_at')->nullable();
            $table->index(['user_id', 'id']);
            $table->index(['user_id', 'read_at', 'id']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('account_notices');
    }
};
