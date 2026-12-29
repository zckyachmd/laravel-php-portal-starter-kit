<?php

namespace App\Console\Commands;

use App\Installation\InstallationProfile;
use Illuminate\Console\Command;
use RuntimeException;

final class CheckInstallationProfile extends Command
{
    protected $signature = 'portal:check-installation-profile';

    protected $description = 'Check the durable product installation marker and expected Team schema';

    public function handle(InstallationProfile $profile): int
    {
        try {
            $mode = $profile->verify();
        } catch (RuntimeException $exception) {
            $this->error('Installation profile is missing, incompatible or unavailable. Reconcile the reviewed installation and product source before proceeding.');

            return self::FAILURE;
        }
        $this->info('Installation profile: '.$mode->value);

        return self::SUCCESS;
    }
}
