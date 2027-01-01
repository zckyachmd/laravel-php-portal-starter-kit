<?php

use Illuminate\Console\Scheduling\CallbackEvent;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Artisan;

it('discovers native operator and maintenance commands with the existing schedule contract', function (): void {
    $tasks = [
        'prune-recovery-code-rotations' => ['* * * * *', false],
        'prune-operations-exports' => ['0 * * * *', true],
        'prune-operations-analytics' => ['0 0 * * *', true],
        'probe-operations-health' => ['* * * * *', true],
        'prune-expired-browser-push' => ['0 0 * * *', true],
        'prune-chat-expired-content' => ['* * * * *', true],
        'publish-scheduled-announcements' => ['* * * * *', true],
        'recover-mail-delivery-intents' => ['* * * * *', true],
        'prune-mail-delivery-history' => ['0 * * * *', true],
    ];
    $commands = Artisan::all();
    foreach ([
        'roles:bootstrap-super-admin', 'app:check', 'product:configure',
        'addons:initialize-fresh-defaults', 'app:install',
        'chat:register-permissions', 'announcements:register-permissions',
        'addons:review-protected-permissions', 'roles:review-protected-core-permissions',
        'catalog:sync',
    ] as $command) {
        expect($commands)->toHaveKey($command);
    }
    $events = array_values(array_filter(app(Schedule::class)->events(), static fn (Event $event): bool => is_string($event->description) && isset($tasks[$event->description])));
    expect($events)->toHaveCount(count($tasks));
    foreach ($events as $event) {
        [$expression, $overlap] = $tasks[$event->description];
        $signature = 'maintenance:'.$event->description;
        expect($commands)->toHaveKey($signature);
        expect($event)->not->toBeInstanceOf(CallbackEvent::class);
        expect($event->command)->toContain($signature);
        expect($event->expression)->toBe($expression);
        expect($event->withoutOverlapping)->toBe($overlap);
        if ($overlap) {
            expect($event->mutexName())->toBe('framework/schedule-'.sha1($event->description));
        }
    }
    expect($commands)->not->toHaveKey('inspire');
    expect($commands['app:install']->getDefinition()->hasOption('check'))->toBeFalse();
    foreach (['migrate', 'db:seed', 'schedule:list', 'queue:work'] as $native) {
        expect($commands)->toHaveKey($native);
    }
    $oldOperatorKeys = [
        'portal:install', 'portal:check-installation-profile', 'portal:catalog',
        'installation:install', 'installation:check-profile',
        'app:roles:bootstrap-super-admin', 'app:addons:initialize-fresh-defaults',
        'app:chat:register-permissions', 'app:news:register-permissions',
        'app:addons:review-protected-permissions', 'app:roles:review-protected-core-permissions',
    ];
    foreach ([...$oldOperatorKeys, ...array_map(static fn (string $task): string => 'app:maintenance:'.$task, array_keys($tasks))] as $removed) {
        expect($commands)->not->toHaveKey($removed);
    }
});

it('keeps mail maintenance safely inactive on an empty installation even when invoked directly', function (): void {
    foreach (['recover-mail-delivery-intents', 'prune-mail-delivery-history'] as $task) {
        $event = collect(app(Schedule::class)->events())->firstWhere('description', $task);
        expect($event)->not->toBeNull();
        expect($event->filtersPass($this->app))->toBeFalse();
        $this->artisan('maintenance:'.$task)->assertSuccessful();
    }
});
