<?php

use App\Console\Commands\ProbeOperationsHealth;
use App\Console\Commands\PruneChatExpiredContent;
use App\Console\Commands\PruneExpiredBrowserPush;
use App\Console\Commands\PruneMailDeliveryHistory;
use App\Console\Commands\PruneOperationsAnalytics;
use App\Console\Commands\PruneOperationsExports;
use App\Console\Commands\PruneRecoveryCodeRotations;
use App\Console\Commands\PublishScheduledAnnouncements;
use App\Console\Commands\RecoverMailDeliveryIntents;
use App\Services\Telemetry\OperationsHealth;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Schema;

// Preserve existing named scheduler mutexes across the callback-to-command change.
$namedMutex = static fn (Event $event): string => 'framework/schedule-'.sha1((string) $event->description);

Schedule::command(PruneRecoveryCodeRotations::class)->name('prune-recovery-code-rotations')->everyMinute();
Schedule::command(PruneOperationsExports::class)->name('prune-operations-exports')->hourly()->withoutOverlapping()->createMutexNameUsing($namedMutex);
Schedule::command(PruneOperationsAnalytics::class)->name('prune-operations-analytics')->daily()->withoutOverlapping()->createMutexNameUsing($namedMutex);
Schedule::command(ProbeOperationsHealth::class)->name('probe-operations-health')->everyMinute()->withoutOverlapping()->createMutexNameUsing($namedMutex)->onSuccess(fn () => app(OperationsHealth::class)->recordSchedulerRun());
Schedule::command(PruneExpiredBrowserPush::class)->name('prune-expired-browser-push')->daily()->withoutOverlapping()->createMutexNameUsing($namedMutex);
Schedule::command(PruneChatExpiredContent::class)->name('prune-chat-expired-content')->everyMinute()->withoutOverlapping()->createMutexNameUsing($namedMutex);
Schedule::command(PublishScheduledAnnouncements::class)->name('publish-scheduled-announcements')->everyMinute()->withoutOverlapping()->createMutexNameUsing($namedMutex);
Schedule::command(RecoverMailDeliveryIntents::class)->name('recover-mail-delivery-intents')->everyMinute()->withoutOverlapping()->createMutexNameUsing($namedMutex)->when(fn () => Schema::hasTable('mail_deliveries'));
Schedule::command(PruneMailDeliveryHistory::class)->name('prune-mail-delivery-history')->hourly()->withoutOverlapping()->createMutexNameUsing($namedMutex)->when(fn () => Schema::hasTable('mail_deliveries'));
