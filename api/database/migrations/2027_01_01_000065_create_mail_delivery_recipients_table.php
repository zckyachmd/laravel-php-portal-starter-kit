<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mail_delivery_recipients', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('delivery_id')->constrained('mail_deliveries')->cascadeOnDelete();
            $table->string('kind', 3);
            $table->text('encrypted_address')->nullable();
            $table->string('masked_address', 320);
            $table->timestamp('created_at');
            $table->index(['delivery_id', 'kind']);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('mail_delivery_recipients');
    }
};
