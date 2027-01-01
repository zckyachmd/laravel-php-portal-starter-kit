<?php

namespace Database\Seeders;

use App\Services\Installation\InstallationSeedState;
use App\Services\Installation\MigrationHistory;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class InstallationStateSeeder extends Seeder
{
    public function run(): void
    {
        throw_unless(DB::transactionLevel() > 0, RuntimeException::class, 'Use DatabaseSeeder for atomic initialization.');
        $history = app(MigrationHistory::class);
        $history->assertPristine(app(Migrator::class));
        $history->assertEmptyApplicationTables(['settings']);
        app(InstallationSeedState::class)->assertSettings();
        $now = now();
        $profile = ProductProfile::current();
        DB::table('installation_identity')->insert([
            'id' => 1, 'product_id' => $profile['product_id'], 'teams_mode' => $profile['teams_mode'],
            'fingerprint_version' => $profile['manifest_version'], 'identity_fingerprint' => ProductProfile::fingerprint($profile),
            'installation_id' => (string) Str::uuid7(), 'schema_contract' => $profile['schema_contract'], 'installed_at' => $now,
        ]);
        foreach (['application', 'authentication', 'operations', 'chat', 'announcements', 'announcements_content', 'navigation'] as $domain) {
            DB::table('settings_revisions')->insert([
                'domain' => $domain, 'version' => 1, 'recovery_epoch' => 1, 'invitation_epoch' => 1, 'updated_at' => $now,
            ]);
        }
        DB::table('access_locks')->insert(['id' => 1, 'sequence' => 0]);
        DB::table('registration_access_defaults')->insert([
            'id' => 1, 'enabled' => false, 'generation' => 1, 'role_snapshot' => '[]', 'updated_at' => $now,
        ]);

    }
}
