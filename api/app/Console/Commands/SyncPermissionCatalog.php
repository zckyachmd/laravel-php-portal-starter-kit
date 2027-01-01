<?php

namespace App\Console\Commands;

use App\Services\Installation\InstallationCatalog;
use App\Services\Installation\InstallationProfile;
use App\Services\Installation\MigrationHistory;
use Illuminate\Console\Command;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;

final class SyncPermissionCatalog extends Command
{
    protected $signature = 'catalog:sync {--check : Verify the installed catalog without changing data}';

    protected $description = 'Synchronize missing core permission definitions and verify existing Portal catalog data.';

    public function handle(Migrator $migrator, InstallationProfile $profile, InstallationCatalog $catalog): int
    {
        try {
            $inserted = DB::transaction(function () use ($migrator, $profile, $catalog): int {
                if (DB::getDriverName() === 'pgsql') {
                    DB::statement("SET LOCAL lock_timeout = '120s'");
                    DB::selectOne('SELECT pg_advisory_xact_lock(741059, 1)');
                } elseif (DB::getDriverName() !== 'sqlite' || app()->isProduction()) {
                    throw new RuntimeException('Use PostgreSQL for concurrent or production catalog checks.');
                }
                app(MigrationHistory::class)->assertComplete($migrator);
                $profile->verify();
                $inserted = $this->option('check') ? 0 : $catalog->syncCoreDefinitions();
                $catalog->verify();

                return $inserted;
            });
        } catch (Throwable $exception) {
            $this->error($exception::class === RuntimeException::class ? $exception->getMessage() : 'Portal catalog verification failed. Review the installed schema and settings.');

            return self::FAILURE;
        }
        $this->info('Portal catalog ready. Core permission definitions added: '.$inserted.'.');

        return self::SUCCESS;
    }
}
