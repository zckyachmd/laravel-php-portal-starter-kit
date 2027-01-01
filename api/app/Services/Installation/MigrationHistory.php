<?php

namespace App\Services\Installation;

use App\Enums\Installation\TeamsMode;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

/** Guards the native migration ledger; Laravel still discovers and executes the files. */
final class MigrationHistory
{
    /** @return array<string, string> */
    public function files(Migrator $migrator): array
    {
        throw_unless($migrator->paths() === [], RuntimeException::class, 'Portal migrations belong in database/migrations.');
        $files = $migrator->getMigrationFiles(database_path('migrations'));
        throw_unless(count($files) >= 65,
            RuntimeException::class, 'The canonical migration baseline is incomplete.');

        return $files;
    }

    /** @return list<string> */
    public function assertKnown(Migrator $migrator, bool $beforeMigration = false): array
    {
        ProductProfile::current();
        $files = array_keys($this->files($migrator));
        $ran = $migrator->repositoryExists() ? $migrator->getRepository()->getRan() : [];
        throw_if(count($ran) !== count(array_unique($ran)) || array_diff($ran, $files) !== [],
            RuntimeException::class, 'The migration ledger is not canonical. Migrate only a new empty installation or restore the matching release.');
        throw_unless(array_slice($files, 0, count($ran)) === $ran,
            RuntimeException::class, 'Canonical migration history is incomplete or out of order.');
        throw_if(Schema::hasTable('chat_conversation_mentions') || Schema::hasTable('chat_mentions'),
            RuntimeException::class, 'Obsolete Chat mentions table. Use a new empty database.');
        throw_if(Schema::hasTable('setting_revisions') || Schema::hasTable('navigation_settings'),
            RuntimeException::class, 'Obsolete settings table. Use a new empty database.');
        if ($ran === []) {
            throw_if(array_diff(array_column(Schema::getTables(), 'name'), ['migrations']) !== [],
                RuntimeException::class, 'Unknown existing tables. Use a new empty database.');
        }
        throw_if(Schema::hasTable('installation_profiles'), RuntimeException::class, 'Obsolete installation profile table. Use a new empty database.');
        if (Schema::hasTable('installation_identity') && DB::table('installation_identity')->exists()) {
            app(InstallationProfile::class)->verifyIdentity();
            throw_unless(count($ran) >= 65, RuntimeException::class, 'Installation identity is incomplete.');
        } elseif ($beforeMigration && $ran !== []) {
            $this->assertEmptyApplicationTables();
        }

        return $ran;
    }

    public function assertComplete(Migrator $migrator): void
    {
        throw_unless($this->assertKnown($migrator) === array_keys($this->files($migrator)),
            RuntimeException::class, 'Canonical migrations are pending. Run the reviewed deployment procedure.');
    }

    public function assertPristine(Migrator $migrator): void
    {
        $this->assertComplete($migrator);
        throw_unless(DB::table('migrations')->useWritePdo()->pluck('batch')->every(fn ($batch): bool => (int) $batch === 1),
            RuntimeException::class, 'Fresh installation requires one unmodified initial migration batch.');
        $expected = [];
        foreach (array_keys($this->files($migrator)) as $name) {
            if (preg_match('/_create_(.+)_table$/D', $name, $match) === 1) {
                $expected[] = $match[1];
            }
        }
        if (ProductProfile::teamsMode() === TeamsMode::SingleWorkspace) {
            $expected = array_diff($expected, CanonicalSchema::TEAM_TABLES);
        }
        $expected[] = 'migrations';
        $actual = array_column(Schema::getTables(), 'name');
        sort($expected);
        sort($actual);
        throw_unless($actual === $expected, RuntimeException::class, 'The fresh database does not have the exact canonical table set.');
        CanonicalSchema::verify(ProductProfile::teamsMode());
    }

    /** @param list<string> $allowed */
    public function assertEmptyApplicationTables(array $allowed = []): void
    {
        foreach (array_column(Schema::getTables(), 'name') as $table) {
            if (! in_array($table, ['migrations', ...$allowed], true)) {
                throw_if(DB::table($table)->useWritePdo()->exists(), RuntimeException::class, 'Fresh initialization requires empty application tables.');
            }
        }
    }
}
