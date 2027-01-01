<?php

namespace App\Console\Commands;

use App\Enums\Modules\AddonKey;
use App\Services\Access\AccessMutationLock;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

final class RegisterChatPermissions extends Command
{
    protected $signature = 'chat:register-permissions {--confirm : Explicitly register only the supported Chat permission definitions}';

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
