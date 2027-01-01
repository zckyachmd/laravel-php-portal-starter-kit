<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_preferences', function (Blueprint $table): void {
            $table->foreignUuid('user_id')->primary()->constrained('users')->cascadeOnDelete();
            $table->string('locale', 8)->nullable()->default(null);
            $table->string('timezone', 64)->nullable()->default(null);
            $table->string('appearance', 16)->nullable()->default(null);
            $table->timestamps();
            $table->boolean('personal_present')->default(false);
            $table->unsignedBigInteger('notice_version')->nullable();
            $table->boolean('export_push_enabled')->default(false);
            $table->timestamp('notice_created_at')->nullable();
            $table->timestamp('notice_updated_at')->nullable();
            $table->boolean('news_push_enabled')->default(false);
            $table->boolean('chat_push_enabled')->default(false);
            $table->boolean('news_email_enabled')->default(false);
            $table->unsignedBigInteger('news_email_version')->default(1);
        });
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('user_preferences');
    }
};
