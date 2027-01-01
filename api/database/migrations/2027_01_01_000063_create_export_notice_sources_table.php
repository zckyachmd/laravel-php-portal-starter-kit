<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('export_notice_sources', function (Blueprint $table): void {
            $table->foreignUuid('notice_id')->primary()->constrained('account_notices')->cascadeOnDelete();
            $table->foreignUuid('export_id')->unique()->constrained('operation_exports')->cascadeOnDelete();
            $table->unsignedBigInteger('push_preference_version')->nullable();
            $table->unsignedBigInteger('actor_access_revision');
            $table->unsignedBigInteger('operations_policy_version');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('export_notice_sources');
    }
};
