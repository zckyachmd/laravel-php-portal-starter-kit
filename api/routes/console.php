<?php

use App\Auth\RecoveryCodeRotation;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::call(fn () => app(RecoveryCodeRotation::class)->pruneExpired())->name('prune-recovery-code-rotations')->everyMinute();
