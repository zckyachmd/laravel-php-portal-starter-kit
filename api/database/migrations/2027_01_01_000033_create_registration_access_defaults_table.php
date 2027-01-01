<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('registration_access_defaults', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->boolean('enabled')->default(false);
            $table->unsignedBigInteger('generation')->default(1);
            $table->uuid('issuer_user_id')->nullable();
            $table->unsignedBigInteger('issuer_revision')->nullable();
            $table->uuid('team_id')->nullable();
            $table->unsignedBigInteger('team_lifecycle_revision')->nullable();
            $table->json('role_snapshot');
            $table->timestamp('updated_at');
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('registration_access_defaults');
    }
};
