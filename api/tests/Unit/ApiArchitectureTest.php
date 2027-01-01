<?php

use App\Enums\Realtime\InvalidationTopic;
use App\Http\Controllers\Api\V1\AccountSessionController;
use App\Http\Controllers\Api\V1\AuthSessionController;
use App\Http\Controllers\Api\V1\PasswordRecoveryController;
use App\Services\Access\PermissionCatalog;
use App\Services\Announcements\AnnouncementManagement;
use App\Services\Announcements\AnnouncementScheduling;
use App\Services\Announcements\AnnouncementWriter;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Modules\NavigationSettings;
use App\Services\Modules\NavigationTree;
use Illuminate\Support\Facades\DB;

arch('read models depend on lower-level collaborators')
    ->expect('App\Queries')
    ->not->toUse(['App\Actions', 'App\Jobs', 'App\Http\Controllers']);

arch('business operations and models do not depend on HTTP controllers')
    ->expect(['App\Actions', 'App\Services', 'App\Models', 'App\Support\Chat', 'App\Enums', 'App\Exceptions'])
    ->not->toUse('App\Http\Controllers');

arch('account, team and announcement actions expose the execute convention')
    ->expect(['App\Actions\Account', 'App\Actions\Teams', 'App\Actions\Announcements'])
    ->toBeFinal()
    ->toHaveMethod('execute');

arch('session and password recovery controllers leave persistence to collaborators')
    ->expect([AccountSessionController::class, AuthSessionController::class, PasswordRecoveryController::class])
    ->not->toUse(DB::class);

arch('account actions receive their dependencies explicitly')
    ->expect('App\Actions\Account')
    ->not->toUse('app');

arch('permission catalog uses the application services namespace')
    ->expect(PermissionCatalog::class)
    ->toBeFinal()
    ->not->toUse('App\\Http\\Controllers');

arch('runtime module and announcement orchestration use service ownership')
    ->expect([
        NavigationSettings::class,
        NavigationTree::class,
        AddonPolicy::class,
        AddonPermissions::class,
        AnnouncementManagement::class,
        AnnouncementWriter::class,
        AnnouncementScheduling::class,
    ])->toBeFinal()
    ->not->toUse('App\Http\Controllers');

it('keeps the realtime topic wire value stable', function (): void {
    $topic = InvalidationTopic::ApplicationPolicy;
    expect($topic->value)->toBe('application-policy')
        ->and(unserialize(serialize($topic)))->toBe($topic);
});
