<?php

use App\Services\Installation\SchemaChecks;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('announcement_email_sources', function (Blueprint $table): void {
            $table->uuid('announcement_id');
            $table->unsignedInteger('publish_generation');
            $table->uuid('user_id');
            $table->boolean('snapshot')->default(true);
            $table->foreign(['announcement_id', 'publish_generation', 'user_id', 'snapshot'], 'news_email_recipient_fk')
                ->references(['announcement_id', 'publish_generation', 'user_id', 'snapshot'])->on('announcement_recipients')->cascadeOnDelete();
            $table->primary(['announcement_id', 'publish_generation', 'user_id'], 'news_email_recipient_pk');
            $table->foreignUuid('delivery_id')->nullable()->constrained('mail_deliveries')->nullOnDelete();
            $table->unique('delivery_id');
            $table->uuid('notice_id');
            $table->unsignedBigInteger('consent_version');
            $table->unsignedBigInteger('policy_version');
            $table->unsignedBigInteger('access_revision');
            $table->timestamp('created_at');
        });
        SchemaChecks::shapeCheck('announcement_email_sources', '{row}snapshot');
    }

    public function down(): void
    {
        throw_unless(app()->environment('testing'), RuntimeException::class, 'Restore the coherent backup for an installed database.');

        Schema::dropIfExists('announcement_email_sources');
    }
};
