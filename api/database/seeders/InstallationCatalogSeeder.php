<?php

namespace Database\Seeders;

use App\Services\Access\PermissionCatalog;
use App\Services\Installation\InstallationSeedState;
use App\Services\Installation\MigrationHistory;
use App\Services\Mail\MailDeliveryPermissionCatalog;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\Permission\PermissionRegistrar;

final class InstallationCatalogSeeder extends Seeder
{
    /** @return list<string> */
    public static function keys(): array
    {
        $keys = [...array_keys(PermissionCatalog::availableGlobal()), ...array_keys(MailDeliveryPermissionCatalog::definitions())];
        $keys = array_values(array_unique($keys));
        sort($keys);

        return $keys;
    }

    public function run(): void
    {
        throw_unless(DB::transactionLevel() > 0, RuntimeException::class, 'Use DatabaseSeeder for atomic initialization.');
        $history = app(MigrationHistory::class);
        $history->assertPristine(app(Migrator::class));
        $history->assertEmptyApplicationTables(InstallationSeedState::DEFAULT_TABLES);
        throw_if(DB::table('permissions')->exists(), RuntimeException::class, 'Permission catalog already exists.');
        $state = app(InstallationSeedState::class);
        $state->assertSettings();
        $state->assertSingletons();
        foreach (self::keys() as $key) {
            DB::table(config('permission.table_names.permissions'))->insert([
                'name' => $key, 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
}
