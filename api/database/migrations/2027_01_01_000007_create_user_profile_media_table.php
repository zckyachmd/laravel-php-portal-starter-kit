<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_profile_media', function (Blueprint $table): void {
            $table->foreignUuid('user_id')->primary()->constrained('users')->cascadeOnDelete();
            foreach (['avatar', 'cover'] as $kind) {
                $table->uuid($kind.'_revision')->nullable();
                $table->longText($kind.'_image')->nullable();
                $table->timestamp($kind.'_created_at')->nullable();
                $table->timestamp($kind.'_updated_at')->nullable();
            }
            $table->string('cover_template', 24)->nullable();
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('user_profile_media');
    }
};
