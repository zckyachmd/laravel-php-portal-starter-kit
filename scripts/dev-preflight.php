<?php

declare(strict_types=1);
use App\Auth\PortalUrl;
use App\Installation\InstallationProfile;
use App\Realtime\Invalidation;
use App\Services\Settings\RuntimeSettings;
use App\Settings\OperationsSettings;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Schema;

function stop(string $message): never
{
    fwrite(STDERR, "Dev preflight: {$message}\n");
    exit(1);
}

try {
    chdir(__DIR__.'/../api');
    require 'vendor/autoload.php';
    $app = require 'bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();

    if (config('app.env') !== 'local') {
        stop('APP_ENV must be local. Refusing to use a non-local environment.');
    }
    if (! filled(config('app.key'))) {
        stop('APP_KEY is missing. Review and generate it manually only for a new local installation.');
    }
    $loopbacks = ['localhost', '127.0.0.1', '::1'];
    $checkDatabase = static function (?string $name) use ($loopbacks): void {
        $name ??= config('database.default');
        $connection = config('database.connections.'.$name);
        if (! is_array($connection) || filled($connection['url'] ?? null) || isset($connection['read']) || isset($connection['write'])) {
            stop('Use a specific local database connection, not a database URL or read/write cluster.');
        }
        $driver = $connection['driver'] ?? null;
        if ($driver === 'sqlite') {
            $path = $connection['database'] ?? null;
            if (! is_string($path) || ! is_file($path)) {
                stop('The local SQLite file must already exist. This command does not create it.');
            }
        } elseif (! in_array($driver, ['pgsql', 'mysql', 'mariadb'], true)
            || ! in_array($connection['host'] ?? null, $loopbacks, true)) {
            stop('Database connection is not a supported loopback local database.');
        }
    };
    $checkDatabase(null);

    if (config('session.driver') !== 'database' || config('session.secure') === true
        || config('session.path') !== '/' || ! in_array(config('session.domain'), [null, '', parse_url((string) config('app.url'), PHP_URL_HOST)], true)) {
        stop('Use the local HTTP database session configuration (root path, matching browser domain, secure cookie off).');
    }
    $checkDatabase(config('session.connection'));
    $checkDatabase(config('queue.connections.database.connection'));
    if (config('cache.default') === 'database') {
        $checkDatabase(config('cache.stores.database.connection'));
        $checkDatabase(config('cache.stores.database.lock_connection'));
    } elseif (! in_array(config('cache.default'), ['file', 'array'], true)) {
        stop('Use the local database, file or array cache driver; remote cache is not permitted here.');
    }

    // All configured database connections were validated before querying any of them.
    $repository = app('migration.repository');
    if (! $repository->repositoryExists()) {
        stop('Local migration ledger is missing. Apply reviewed migrations manually against the intended local database.');
    }
    $files = array_keys(app('migrator')->getMigrationFiles([database_path('migrations')]));
    if (array_diff($files, $repository->getRan()) !== []) {
        stop('Local migrations are pending. Review and apply them manually; this launcher never migrates.');
    }
    app(InstallationProfile::class)->verify();
    $runtimeSettings = class_exists(RuntimeSettings::class);
    $analyticsEnabled = $runtimeSettings
        ? app(RuntimeSettings::class)->read(OperationsSettings::class)->analytics_enabled
        : config('operations.analytics_enabled') === true;
    if ($analyticsEnabled && ($argv[2] ?? '0') !== '1') {
        stop($runtimeSettings
            ? 'Analytics collection is enabled in Settings > Operations. Include --scheduler for retention and health sampling.'
            : 'Explicit local analytics collection requires --scheduler (health and expiry).');
    }

    if (! Schema::connection(config('session.connection') ?? config('database.default'))->hasTable(config('session.table'))
        || ! Schema::connection(config('queue.connections.database.connection') ?? config('database.default'))->hasTable(config('queue.connections.database.table'))) {
        stop('The configured local session or queue table is unavailable.');
    }
    if ((int) config('queue.connections.database.retry_after') <= 30) {
        stop('Database queue retry_after must exceed the 30-second worker timeout.');
    }
    if (($argv[1] ?? '0') === '1' && ! Invalidation::enabled()) {
        stop('The optional Reverb foundation could not be enabled with this local configuration.');
    }
    // Sole stdout value is the non-secret canonical SPA path; launcher passes
    // it to Vite. Empty string means root.
    echo PortalUrl::prefix();
} catch (Throwable) {
    stop('Local configuration or database is unavailable. Review your local .env and intended database; nothing was migrated or started.');
}
