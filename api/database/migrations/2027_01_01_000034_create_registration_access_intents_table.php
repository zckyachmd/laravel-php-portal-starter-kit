<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('registration_access_intents', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->unique()->constrained('users')->restrictOnDelete();
            $table->unsignedBigInteger('recipient_access_revision');
            $table->unsignedBigInteger('generation');
            $table->unsignedBigInteger('auth_version');
            $table->uuid('issuer_user_id');
            $table->unsignedBigInteger('issuer_revision');
            $table->uuid('team_id')->nullable();
            $table->unsignedBigInteger('team_lifecycle_revision')->nullable();
            $table->json('role_snapshot');
            $table->string('state', 16)->default('pending');
            $table->string('resolution', 32)->nullable();
            $table->timestamp('expires_at');
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('registration_access_intents');
    }
};
