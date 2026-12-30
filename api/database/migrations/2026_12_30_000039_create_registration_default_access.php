<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_registration_default_access', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->boolean('enabled')->default(false);
            $table->unsignedBigInteger('generation')->default(1);
            $table->unsignedBigInteger('issuer_user_id')->nullable();
            $table->unsignedBigInteger('issuer_revision')->nullable();
            $table->uuid('team_id')->nullable();
            $table->unsignedBigInteger('team_lifecycle_revision')->nullable();
            $table->json('role_snapshot');
            $table->timestamp('updated_at');
        });
        DB::table('portal_registration_default_access')->insert([
            'id' => 1, 'enabled' => false, 'generation' => 1, 'role_snapshot' => '[]', 'updated_at' => now(),
        ]);
        Schema::create('portal_registration_default_intents', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignId('user_id')->unique()->constrained('users')->restrictOnDelete();
            $table->unsignedBigInteger('recipient_access_revision');
            $table->unsignedBigInteger('generation');
            $table->unsignedBigInteger('auth_version');
            $table->unsignedBigInteger('issuer_user_id');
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
        throw new RuntimeException('Registration admission history requires a reviewed forward-compatible recovery.');
    }
};
