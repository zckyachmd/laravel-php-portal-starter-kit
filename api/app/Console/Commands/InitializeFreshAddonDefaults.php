<?php

namespace App\Console\Commands;

use App\Enums\Modules\AddonKey;
use App\Services\Modules\Addons\FreshAddonDefaults;
use Illuminate\Console\Command;
use Throwable;

final class InitializeFreshAddonDefaults extends Command
{
    protected $signature = 'addons:initialize-fresh-defaults {--confirm : Explicitly initialize this empty new installation with the default available add-ons}';

    protected $description = 'Initialize available Announcements and Chat defaults on an empty first installation; no role or account grants.';

    public function handle(FreshAddonDefaults $defaults): int
    {
        if (! $this->option('confirm')) {
            $this->warn('No add-on defaults changed.');

            return self::FAILURE;
        }
        $ok = true;
        foreach (AddonKey::cases() as $key) {
            try {
                $result = $defaults->initialize($key);
                if ($result === 'unavailable') {
                    $this->warn($key->value.' is unavailable. Verify the reviewed deployment prerequisites before continuing.');
                    $ok = false;
                } else {
                    $this->info($key->value.' fresh default initialized. No grants.');
                }
            } catch (Throwable) {
                $this->error($key->value.' fresh defaults not changed. Existing installations use reviewed module settings.');
                $ok = false;
            }
        }

        return $ok ? self::SUCCESS : self::FAILURE;
    }
}
