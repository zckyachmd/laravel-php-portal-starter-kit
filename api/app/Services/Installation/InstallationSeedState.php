<?php

namespace App\Services\Installation;

use Database\Seeders\InstallationCatalogSeeder;
use Database\Seeders\InstallationSettingsSeeder;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Distinguishes a fully seeded, untouched installation from an existing or partial database. */
final class InstallationSeedState
{
    public const DEFAULT_TABLES = ['settings', 'installation_identity', 'settings_revisions',
        'access_locks', 'registration_access_defaults', 'permissions'];

    public function assertReadyForBootstrap(): void
    {
        $history = app(MigrationHistory::class);
        $history->assertPristine(app(Migrator::class));
        $history->assertEmptyApplicationTables(self::DEFAULT_TABLES);
        $this->assertSettings();
        $this->assertSingletons();
        throw_unless(DB::table('permissions')->where('guard_name', 'web')->orderBy('name')->pluck('name')->all() === InstallationCatalogSeeder::keys()
            && DB::table('permissions')->count() === count(InstallationCatalogSeeder::keys()),
            RuntimeException::class, 'The initial permission catalog differs. Review it instead of creating an administrator.');
    }

    public function assertSettings(): void
    {
        $expected = [];
        foreach (InstallationSettingsSeeder::defaults() as $group => $values) {
            foreach ($values as $key => $value) {
                $expected[$group.'.'.$key] = $value;
            }
        }
        $actual = [];
        foreach (DB::table('settings')->useWritePdo()->get(['group', 'name', 'locked', 'payload']) as $row) {
            throw_if((bool) $row->locked, RuntimeException::class, 'Initial settings have been modified.');
            $actual[$row->group.'.'.$row->name] = json_decode($row->payload, true, flags: JSON_THROW_ON_ERROR);
        }
        ksort($expected);
        ksort($actual);
        throw_unless($actual === $expected, RuntimeException::class, 'Initial settings are missing or modified. Preserve them and review the bootstrap.');
    }

    public function assertSingletons(): void
    {
        app(InstallationProfile::class)->verify();
        $revisions = DB::table('settings_revisions')->orderBy('domain')->get(['domain', 'version', 'recovery_epoch', 'invitation_epoch']);
        $domains = ['announcements', 'announcements_content', 'application', 'authentication', 'chat', 'navigation', 'operations'];
        throw_unless($revisions->pluck('domain')->all() === $domains
            && $revisions->every(fn ($row): bool => (int) $row->version === 1 && (int) $row->recovery_epoch === 1 && (int) $row->invitation_epoch === 1),
            RuntimeException::class, 'Initial setting revisions are missing or modified.');
        $lock = DB::table('access_locks')->where('id', 1)->first();
        $registration = DB::table('registration_access_defaults')->where('id', 1)->first();
        throw_unless(DB::table('installation_identity')->count() === 1
            && DB::table('access_locks')->count() === 1 && $lock !== null && (int) $lock->sequence === 0
            && DB::table('registration_access_defaults')->count() === 1 && $registration !== null
            && ! (bool) $registration->enabled && (int) $registration->generation === 1
            && json_decode($registration->role_snapshot, true, flags: JSON_THROW_ON_ERROR) === [],
            RuntimeException::class, 'Initial singleton settings are missing or modified.');
    }
}
