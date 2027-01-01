<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pending_recovery_rotations', function (Blueprint $table): void {
            $table->foreignUuid('user_id')->primary()->constrained('users')->cascadeOnDelete();
            $table->uuid('candidate_id')->unique();
            $table->string('session_digest', 64);
            $table->string('security_digest', 64);
            $table->text('encrypted_codes');
            $table->timestamp('expires_at')->index();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('pending_recovery_rotations');
    }
};
