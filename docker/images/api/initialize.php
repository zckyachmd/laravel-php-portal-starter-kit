<?php

$database = new PDO(
    'pgsql:host=postgres;port=5432;dbname='.getenv('DB_DATABASE'),
    getenv('DB_USERNAME'),
    getenv('DB_PASSWORD'),
);

if (! $database->query("SELECT to_regclass('portal_dev_initialization')")->fetchColumn()) {
    exit;
}

if ($database->query('SELECT pending FROM portal_dev_initialization')->fetchColumn()) {
    passthru('php artisan migrate --no-interaction', $status);
    if ($status !== 0) {
        fwrite(STDERR, "Fix the migration and retry make dev.
");
        exit($status);
    }
    $database->exec('UPDATE portal_dev_initialization SET pending = false');
}
