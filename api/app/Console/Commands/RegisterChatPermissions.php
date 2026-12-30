<?php

namespace App\Console\Commands;

use App\Access\AccessMutationLock;
use App\Installation\InstallationProfile;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

final class RegisterChatPermissions extends Command
{
    protected $signature = 'app:chat:register-permissions {--confirm : Explicitly register only the supported Chat permission definitions}';

    protected $description = 'Opt in to exact Chat direct-runtime permission definitions. No grants, activation or key provisioning.';

    public function handle(InstallationProfile $profile, RuntimeSettings $settings, AddonPermissions $permissions): int
    {
        if (! $this->option('confirm')) {
            $this->warn('No Chat permission definitions were changed.');

            return self::FAILURE;
        }
        try {
            DB::transaction(function () use ($profile, $settings, $permissions): void {
                AccessMutationLock::acquire();
                $profile->verify();
                abort_unless(Schema::hasTable('chat_conversations') && Schema::hasTable('chat_participants') && Schema::hasTable('chat_messages') && Schema::hasTable('chat_message_operations') && Schema::hasTable('chat_mentions')
                    && Schema::hasColumns('chat_participants', ['admitted_access_revision', 'admitted_auth_policy_version', 'admitted_chat_policy_version', 'admitted_security_version']), 503);
                $settings->revision('chat', true);
                abort_if($settings->read(ChatSettings::class)->enabled, 409);
                $permissions->register(AddonKey::Chat);
            });
        } catch (Throwable) {
            $this->error('Chat registration unavailable. No permission grants or activation were performed.');

            return self::FAILURE;
        }
        $this->info('Chat permission definitions registered. No permissions granted; Chat stays OFF.');

        return self::SUCCESS;
    }
}
