<?php

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Services\Settings\RuntimeSettings;
use App\Settings\NewsSettings;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;

return new class extends Migration
{
    public function up(): void
    {
        $mode = app(InstallationProfile::class)->verify();
        DB::transaction(function () use ($mode): void {
            Schema::create('portal_announcements', function (Blueprint $table) use ($mode): void {
                $table->uuid('id')->primary();
                $table->enum('scope_kind', $mode === TeamsMode::TeamWorkspace ? ['global', 'teams'] : ['global']);
                $table->enum('status', ['draft', 'published', 'archived'])->default('draft');
                $table->unsignedBigInteger('revision')->default(1);
                $table->unsignedInteger('publish_generation')->default(0);
                $table->unsignedBigInteger('publish_eligible_count')->default(0);
                $table->unsignedBigInteger('publish_inbox_count')->default(0);
                $table->string('title', 120);
                $table->text('body_markdown');
                $table->unsignedSmallInteger('expiry_days');
                $table->boolean('pinned')->default(false);
                $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
                $table->foreignId('updated_by')->constrained('users')->restrictOnDelete();
                $table->unsignedBigInteger('published_revision')->nullable();
                $table->timestamp('published_at')->nullable();
                $table->timestamp('expires_at')->nullable();
                $table->unsignedBigInteger('archived_revision')->nullable();
                $table->timestamp('archived_at')->nullable();
                $table->timestamps();
                $table->unique(['id', 'publish_generation'], 'announcement_generation_unique');
                $table->index(['scope_kind', 'status', 'published_at']);
                $table->index(['status', 'expires_at']);
                $table->index(['status', 'archived_at']);
            });
            if ($mode === TeamsMode::TeamWorkspace) {
                Schema::create('portal_announcement_teams', function (Blueprint $table): void {
                    $table->foreignUuid('announcement_id')->constrained('portal_announcements')->cascadeOnDelete();
                    $table->foreignUuid('team_id')->constrained('teams')->restrictOnDelete();
                    $table->primary(['announcement_id', 'team_id']);
                    $table->index(['team_id', 'announcement_id']);
                });
            }
            Schema::create('portal_announcement_recipients', function (Blueprint $table): void {
                $table->uuid('announcement_id');
                $table->unsignedInteger('publish_generation');
                $table->foreign(['announcement_id', 'publish_generation'], 'announcement_recipient_generation_fk')->references(['id', 'publish_generation'])->on('portal_announcements')->cascadeOnDelete();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->timestamp('recorded_at');
                $table->boolean('inbox_created')->default(false);
                $table->enum('push_state', ['pending', 'queued', 'processing', 'accepted', 'failed', 'skipped', 'unknown'])->default('skipped');
                $table->timestamp('push_updated_at')->nullable();
                $table->primary(['announcement_id', 'publish_generation', 'user_id'], 'announcement_recipient_pk');
                $table->index(['user_id', 'recorded_at']);
            });

            Schema::table('account_notification_preferences', function (Blueprint $table): void {
                $table->boolean('news_push_enabled')->default(false);
            });
            Schema::create('portal_news_notice_sources', function (Blueprint $table): void {
                $table->foreignUuid('notice_id')->primary()->constrained('account_notices')->cascadeOnDelete();
                $table->uuid('announcement_id');
                $table->unsignedInteger('publish_generation');
                $table->unsignedBigInteger('user_id');
                $table->foreign(['announcement_id', 'publish_generation', 'user_id'], 'news_notice_recipient_fk')
                    ->references(['announcement_id', 'publish_generation', 'user_id'])->on('portal_announcement_recipients')->cascadeOnDelete();
                $table->unique(['announcement_id', 'publish_generation', 'user_id'], 'news_notice_recipient_unique');
                $table->unsignedBigInteger('push_preference_version')->nullable();
                $table->unsignedBigInteger('actor_access_revision');
                $table->unsignedBigInteger('news_policy_version');
            });
            Schema::create('portal_news_events', function (Blueprint $table): void {
                $table->uuid('id')->primary();
                $table->uuid('announcement_id');
                $table->uuid('team_id')->nullable();
                $table->unsignedBigInteger('actor_user_id');
                $table->enum('action', ['draft.created', 'draft.updated', 'published', 'archived']);
                $table->unsignedBigInteger('version');
                $table->timestamp('created_at');
                $table->index(['team_id', 'created_at']);
                $table->index(['announcement_id', 'version']);
            });
            $repository = SettingsRepositoryFactory::create();
            foreach ([
                'enabled' => false,
                'default_expiry_days' => 30,
                'archive_retention_days' => 180,
                'push_enabled' => false,
                'email_enabled' => false,
            ] as $key => $value) {
                $repository->createProperty(NewsSettings::group(), $key, $value);
            }
            DB::table('portal_settings_revisions')->insert([
                'domain' => NewsSettings::group(),
                'version' => 1,
                'recovery_epoch' => 1,
                'invitation_epoch' => 1,
                'updated_at' => now(),
            ]);
            DB::table('portal_settings_revisions')->insert([
                'domain' => 'announcements_content', 'version' => 1, 'recovery_epoch' => 1,
                'invitation_epoch' => 1, 'updated_at' => now(),
            ]);
            app(RuntimeSettings::class)->read(NewsSettings::class);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('News foundation is forward-only. Use reviewed recovery or restore the coherent pre-migration backup.');
    }
};
