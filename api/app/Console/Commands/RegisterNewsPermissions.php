<?php

namespace App\Console\Commands;

use App\Access\AccessMutationLock;
use App\Installation\InstallationProfile;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\Services\Settings\RuntimeSettings;
use App\Settings\NewsSettings;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class RegisterNewsPermissions extends Command
{
    protected $signature = 'app:news:register-permissions {--confirm : Explicitly acknowledge registration without any role grants}';

    protected $description = 'Register only News optional permission definitions; never grants or enables News';

    public function handle(AddonPermissions $permissions, RuntimeSettings $settings, InstallationProfile $profile): int
    {
        if (! $this->option('confirm')) {
            $this->error('Explicit --confirm is required. This command never grants permissions.');

            return self::FAILURE;
        }
        $profile->verify();
        if (! Schema::hasTable('portal_announcements') || ! Schema::hasTable('portal_announcement_recipients')) {
            $this->error('Apply the reviewed News schema before permission registration.');

            return self::FAILURE;
        }
        DB::transaction(function () use ($permissions, $settings): void {
            AccessMutationLock::acquire();
            $settings->revision(NewsSettings::group(), true);
            abort_if($settings->read(NewsSettings::class)->enabled, 409, 'Disable News before registration.');
            $permissions->register(AddonKey::News);
        });
        $this->info('News permission definitions registered. No permission grants or activation changed.');

        return self::SUCCESS;
    }
}
