<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_notification_preferences', function (Blueprint $table): void {
            $table->foreignId('user_id')->primary()->constrained('users')->cascadeOnDelete();
            $table->unsignedBigInteger('version')->default(1);
            $table->boolean('export_push_enabled')->default(false);
            $table->timestamps();
        });

        Schema::create('account_notice_export_sources', function (Blueprint $table): void {
            $table->foreignUuid('notice_id')->primary()->constrained('account_notices')->cascadeOnDelete();
            $table->foreignUuid('export_id')->unique()->constrained('portal_operations_exports')->cascadeOnDelete();
            $table->unsignedBigInteger('push_preference_version')->nullable();
            $table->unsignedBigInteger('actor_access_revision');
            $table->unsignedBigInteger('operations_policy_version');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_notice_export_sources');
        Schema::dropIfExists('account_notification_preferences');
    }
};
