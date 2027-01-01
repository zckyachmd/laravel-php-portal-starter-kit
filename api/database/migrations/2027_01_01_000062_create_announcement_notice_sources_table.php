<?php

use App\Services\Installation\SchemaChecks;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('announcement_notice_sources', function (Blueprint $table): void {
            $table->foreignUuid('notice_id')->primary()->constrained('account_notices')->cascadeOnDelete();
            $table->uuid('announcement_id');
            $table->unsignedInteger('publish_generation');
            $table->uuid('user_id');
            $table->boolean('snapshot')->default(true);
            $table->foreign(['announcement_id', 'publish_generation', 'user_id', 'snapshot'], 'news_notice_recipient_fk')
                ->references(['announcement_id', 'publish_generation', 'user_id', 'snapshot'])->on('announcement_recipients')->cascadeOnDelete();
            $table->unique(['announcement_id', 'publish_generation', 'user_id'], 'news_notice_recipient_unique');
            $table->unsignedBigInteger('push_preference_version')->nullable();
            $table->unsignedBigInteger('actor_access_revision');
            $table->unsignedBigInteger('news_policy_version');
        });
        SchemaChecks::shapeCheck('announcement_notice_sources', '{row}snapshot');
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('announcement_notice_sources');
    }
};
