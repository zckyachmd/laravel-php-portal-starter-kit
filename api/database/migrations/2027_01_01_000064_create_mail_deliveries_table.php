<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mail_deliveries', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('source', 32);
            $table->uuid('source_reference')->nullable();
            $table->uuid('account_id')->nullable();
            $table->string('subject', 255)->nullable();
            $table->text('preview_html')->nullable();
            $table->text('preview_text')->nullable();
            $table->string('template_hash', 64)->nullable();
            $table->string('state', 24);
            $table->unsignedInteger('attempt_count')->default(0);
            $table->unsignedBigInteger('source_generation')->nullable();
            $table->timestamp('claim_by');
            $table->timestamp('expires_at');
            $table->timestamp('preview_expires_at');
            $table->timestamp('accepted_at')->nullable();
            $table->string('failure_code', 32)->nullable();
            $table->timestamps();
            $table->index(['state', 'created_at']);
            $table->index(['state', 'claim_by']);
            $table->index(['source', 'created_at']);
            $table->index('expires_at');

            $table->timestamp('requested_at')->nullable();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('mail_deliveries');
    }
};
