<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('settings_revisions', function (Blueprint $table): void {
            $table->string('domain', 32)->primary();
            $table->unsignedBigInteger('version');
            $table->unsignedBigInteger('recovery_epoch');
            $table->unsignedBigInteger('invitation_epoch');
            $table->timestamp('updated_at');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('settings_revisions');
    }
};
