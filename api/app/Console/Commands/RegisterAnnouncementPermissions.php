<?php

namespace App\Console\Commands;

use App\Enums\Modules\AddonKey;
use App\Services\Access\AccessMutationLock;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

final class RegisterAnnouncementPermissions extends Command
{
    protected $signature = 'announcements:register-permissions {--confirm : Explicitly acknowledge registration without any role grants}';

    protected $description = 'Register only optional Announcements permission definitions; never grants permissions or enables Announcements.';

    public function handle(AddonPermissions $permissions, RuntimeSettings $settings, InstallationProfile $profile): int
    {
        if (! $this->option('confirm')) {
            $this->error('Explicit --confirm is required. This command never grants permissions.');

            return self::FAILURE;
        }
        $profile->verify();
        DB::transaction(function () use ($permissions, $settings): void {
            AccessMutationLock::acquire();
            $settings->revision(AnnouncementSettings::group(), true);
            abort_if($settings->read(AnnouncementSettings::class)->enabled, 409, 'Disable Announcements before registration.');
            $permissions->register(AddonKey::News);
        });
        $this->info('Announcements permission definitions registered. No permission grants or activation changed.');

        return self::SUCCESS;
    }
}
