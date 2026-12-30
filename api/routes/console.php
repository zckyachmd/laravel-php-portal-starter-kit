<?php

use App\Auth\RecoveryCodeRotation;
use App\Chat\ChatRetentionPruner;
use App\Inbox\Push\PushSubscriptions;
use App\Services\Operations\OperationsExports;
use App\Services\Telemetry\OperationsHealth;
use App\Services\Telemetry\OperationsTelemetry;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::call(fn () => app(RecoveryCodeRotation::class)->pruneExpired())->name('prune-recovery-code-rotations')->everyMinute();
Schedule::call(fn () => app(OperationsExports::class)->pruneExpired())->name('prune-operations-exports')->hourly()->withoutOverlapping();
Schedule::call(fn () => app(OperationsTelemetry::class)->pruneExpired())->name('prune-operations-analytics')->daily()->withoutOverlapping();
Schedule::call(fn () => app(OperationsHealth::class)->probe())->name('probe-operations-health')->everyMinute()->withoutOverlapping();

Schedule::call(fn () => app(PushSubscriptions::class)->pruneExpired())->name('prune-expired-browser-push')->daily()->withoutOverlapping();

Schedule::call(fn () => app(ChatRetentionPruner::class)->pruneExpired())->name('prune-chat-expired-content')->everyMinute()->withoutOverlapping();
