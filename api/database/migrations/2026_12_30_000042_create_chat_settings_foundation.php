<?php

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\LaravelSettings\Factories\SettingsRepositoryFactory;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $teams = app(InstallationProfile::class)->verify() === TeamsMode::TeamWorkspace;
            $defaults = [
                'enabled' => false,
                'dm_enabled' => true,
                'team_channels_enabled' => $teams,
                'recipient_policy' => 'all_eligible',
                'message_max_characters' => 4000,
                'account_messages_per_minute' => 30,
                'conversation_messages_per_minute' => 20,
                'channel_max_participants' => 100,
                'team_max_channels' => 50,
                'message_max_mentions' => 10,
                'edit_window_minutes' => 15,
                'author_delete_enabled' => true,
                'markdown_enabled' => true,
                'links_enabled' => false,
                'retention_days' => 90,
                'push_allowed' => false,
                'email_allowed' => false,
                'notification_category' => 'dm_mentions',
                'oversight_enabled' => false,
            ];
            $repository = SettingsRepositoryFactory::create();
            foreach ($defaults as $name => $value) {
                $repository->createProperty('chat', $name, $value);
            }
            DB::table('portal_settings_revisions')->insert([
                'domain' => 'chat',
                'version' => 1,
                'recovery_epoch' => 1,
                'invitation_epoch' => 1,
                'updated_at' => now(),
            ]);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Chat policy history requires a reviewed forward-compatible recovery.');
    }
};
