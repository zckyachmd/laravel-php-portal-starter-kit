<?php

namespace App\Providers;

use App\Services\Installation\InstallationProfile;
use App\Services\Installation\MigrationHistory;
use App\Support\Installation\ProductProfile;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Database\Events\MigrationsStarted;
use Illuminate\Database\Events\MigrationStarted;
use Illuminate\Database\Events\NoPendingMigrations;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;
use ReflectionClass;
use RuntimeException;

final class DatabaseServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Event::listen(CommandStarting::class, function (CommandStarting $event): void {
            if (in_array($event->command, ['migrate', 'migrate:fresh', 'migrate:refresh', 'migrate:reset', 'migrate:rollback', 'migrate:install', 'db:seed'], true)) {
                ProductProfile::current();
            }
            if (in_array($event->command, ['queue:work', 'queue:listen', 'schedule:work', 'schedule:run', 'reverb:start', 'serve'], true)) {
                app(InstallationProfile::class)->verifyMarker();
            }
        });
        // Native Artisan migration commands retain their own execution and ordering.
        foreach ([MigrationsStarted::class, NoPendingMigrations::class] as $event) {
            Event::listen($event, function ($migration): void {
                if ($migration->method === 'up') {
                    app(MigrationHistory::class)->assertKnown(app(Migrator::class), beforeMigration: true);
                }
            });
        }
        Event::listen(MigrationStarted::class, function (MigrationStarted $event): void {
            if ($event->method === 'up') {
                ProductProfile::current();
                $file = app(MigrationHistory::class)->files(app(Migrator::class))[$event->name] ?? null;
                throw_unless($file !== null && realpath($file) === realpath((new ReflectionClass($event->migration))->getFileName()),
                    RuntimeException::class, 'Only native canonical migration files may execute.');
            }
        });
    }
}
