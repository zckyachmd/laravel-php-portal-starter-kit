<?php

namespace App\Console\Commands;

use App\Services\Installation\InstallationCatalog;
use App\Services\Installation\InstallationProfile;
use App\Services\Installation\MigrationHistory;
use App\Support\Installation\ProductProfile;
use Illuminate\Console\Command;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Throwable;

final class CheckApplication extends Command
{
    protected $signature = 'app:check';

    protected $description = 'Verify application installation readiness without making changes.';

    public function handle(Migrator $migrator, MigrationHistory $history, InstallationProfile $profile, InstallationCatalog $catalog): int
    {
        try {
            ProductProfile::current();
            DB::transaction(function () use ($migrator, $history, $profile, $catalog): void {
                if (DB::getDriverName() === 'pgsql') {
                    DB::statement("SET LOCAL lock_timeout = '120s'");
                    DB::selectOne('SELECT pg_advisory_xact_lock(741059, 1)');
                } elseif (DB::getDriverName() !== 'sqlite' || app()->isProduction()) {
                    throw new RuntimeException('Use PostgreSQL for concurrent or production installations.');
                }

                ProductProfile::current();
                $ran = $history->assertKnown($migrator);
                $pending = array_diff(array_keys($history->files($migrator)), $ran);
                if ($ran === [] || ($pending === [] && Schema::hasTable('users') && ! DB::table('users')->useWritePdo()->exists())) {
                    throw new RuntimeException('Portal administrator bootstrap is pending.');
                }
                $profile->verifyIdentity();
                if ($pending !== []) {
                    throw new RuntimeException('Pending migrations. Run the deployment procedure before startup.');
                }

                $profile->verify();
                $catalog->verify();
            });
        } catch (Throwable $exception) {
            $this->error('Portal installation or readiness check failed. Verify the database, installation profile and bootstrap settings.');
            if ($exception::class === RuntimeException::class) {
                $this->error($exception->getMessage());
            }

            return self::FAILURE;
        }

        $this->info('Portal ready.');

        return self::SUCCESS;
    }
}
