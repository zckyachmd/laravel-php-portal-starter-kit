<?php

namespace Database\Seeders;

use App\Services\Installation\InstallationCatalog;
use App\Services\Installation\InstallationSeedState;
use App\Services\Installation\MigrationHistory;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class DatabaseSeeder extends Seeder
{
    /** Required deployment defaults only. Sample data and credentials are never seeded here. */
    public function run(): void
    {
        DB::transaction(function (): void {
            if (DB::getDriverName() === 'pgsql') {
                DB::statement("SET LOCAL lock_timeout = '120s'");
                DB::selectOne('SELECT pg_advisory_xact_lock(741059, 1)');
            } elseif (DB::getDriverName() !== 'sqlite' || app()->isProduction()) {
                throw new RuntimeException('Use PostgreSQL for production or concurrent initialization.');
            }
            $history = app(MigrationHistory::class);
            $history->assertComplete(app(Migrator::class));
            if (DB::table('installation_identity')->exists()) {
                if (DB::table('users')->exists()) {
                    app(InstallationCatalog::class)->verify();
                } else {
                    app(InstallationSeedState::class)->assertReadyForBootstrap();
                }

                return;
            }
            $history->assertPristine(app(Migrator::class));
            $history->assertEmptyApplicationTables();
            $this->call([InstallationSettingsSeeder::class, InstallationStateSeeder::class, InstallationCatalogSeeder::class]);
            app(InstallationSeedState::class)->assertReadyForBootstrap();
        });
    }
}
