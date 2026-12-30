<?php

use App\Auth\PortalSession;
use App\Inbox\Push\PushDelivery;
use App\Inbox\Push\PushSubscriptions;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Operations\OperationsExports;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
    setRuntimeFixture('operations', ['exports_enabled' => true]);
    config(['webpush.enabled' => false]);
    Queue::fake();
});

function notificationPreferenceActor(bool $export = true): User
{
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, ...($export ? ['activity.view', 'activity.export'] : [])]);

    return $actor->refresh();
}

function notificationPreferenceSession(User $user): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)];
}

function notificationPreferencePushConfiguration(): void
{
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'webpush.enabled' => true, 'webpush.subject' => 'mailto:fixture@example.test',
        'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
}

function notificationPreferenceBody(User $user, int $version, bool $enabled): array
{
    return ['account_id' => (string) $user->id, 'version' => $version,
        'changes' => [['category' => 'export_jobs', 'channel' => 'browser_push', 'enabled' => $enabled]]];
}

function notificationPreferenceRegister(User $user, string $suffix): array
{
    $id = Str::random(40);
    DB::table('sessions')->insert(['id' => $id, 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $request = Request::create('/synthetic');
    $session = new Store('notification-preference-fixture', new ArraySessionHandler(120), $id);
    $session->start();
    $session->put('portal.credential_proof', app(PortalSession::class)->credentialFingerprint($user));
    $request->setLaravelSession($session);
    $keys = VAPID::createVapidKeys();
    $subscription = ['endpoint' => 'https://fcm.googleapis.com/fcm/send/fixture-'.$suffix,
        'keys' => ['p256dh' => $keys['publicKey'], 'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=')]];
    app(PushSubscriptions::class)->register($user, $request, $subscription);

    return [$request, $subscription];
}

function notificationPreferenceReadyExport(User $user): array
{
    $service = app(OperationsExports::class);
    $receipt = $service->enqueue($user, 'activity', null, ['scope' => 'app'], ['time']);
    $service->generate($receipt['id']);
    $source = DB::table('account_notice_export_sources')->where('export_id', $receipt['id'])->firstOrFail();

    return [$receipt['id'], (string) $source->notice_id];
}

it('exposes only actual applicable categories and locks security and unsupported channels', function (): void {
    $path = '/api/v1/account/notification-preferences';
    $this->getJson($path)->assertUnauthorized();
    $ordinary = notificationPreferenceActor(false);
    $this->actingAs($ordinary, 'web')->withSession(notificationPreferenceSession($ordinary));
    $this->getJson($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
        ->assertExactJson(['account_id' => (string) $ordinary->id, 'version' => 1, 'categories' => [[
            'key' => 'account_security', 'channels' => [
                ['key' => 'in_app', 'enabled' => true, 'configurable' => false, 'available' => true],
                ['key' => 'browser_push', 'enabled' => true, 'configurable' => false, 'available' => false],
            ],
        ]]]);
    $this->patchJson($path, notificationPreferenceBody($ordinary, 1, true))->assertForbidden();
    $actor = notificationPreferenceActor();
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $this->getJson($path)->assertOk()->assertJsonCount(2, 'categories')
        ->assertJsonPath('categories.1.key', 'export_jobs')
        ->assertJsonPath('categories.1.channels.1', ['key' => 'browser_push', 'enabled' => true, 'configurable' => true, 'available' => false]);
    $valid = notificationPreferenceBody($actor, 1, true);
    $this->patchJson($path, [...$valid, 'account_id' => (string) $ordinary->id])->assertConflict();
    $this->patchJson($path, $valid)->assertUnprocessable();
    foreach ([['account_security', 'browser_push'], ['export_jobs', 'email'], ['chat', 'browser_push']] as [$category, $channel]) {
        $this->patchJson($path, [...$valid, 'changes' => [['category' => $category, 'channel' => $channel, 'enabled' => true]]])->assertUnprocessable();
    }
    $this->patchJson($path, [...$valid, 'changes' => [['category' => 'export_jobs', 'channel' => 'browser_push', 'enabled' => 'true']]])->assertUnprocessable();
    $this->assertDatabaseCount('account_notification_preferences', 0);
    setRuntimeFixture('operations', ['exports_enabled' => false]);
    $this->getJson($path)->assertOk()->assertJsonCount(1, 'categories');
});

it('updates only the current account with version CAS and permits revoking consent when delivery is unavailable', function (): void {
    notificationPreferencePushConfiguration();
    $path = '/api/v1/account/notification-preferences';
    $actor = notificationPreferenceActor();
    $other = notificationPreferenceActor();
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $this->getJson($path)->assertOk()->assertJsonPath('version', 1)->assertJsonPath('categories.1.channels.1.configurable', true);
    $this->patchJson($path, notificationPreferenceBody($actor, 1, false))->assertOk()->assertJsonPath('version', 2)->assertJsonPath('categories.1.channels.1.enabled', false);
    $this->patchJson($path, notificationPreferenceBody($actor, 2, false))->assertOk()->assertJsonPath('version', 2);
    $this->patchJson($path, notificationPreferenceBody($actor, 2, true))->assertOk()->assertJsonPath('version', 3)->assertJsonPath('categories.1.channels.1.enabled', true);
    $this->patchJson($path, notificationPreferenceBody($actor, 1, false))->assertConflict();
    $this->patchJson($path, notificationPreferenceBody($actor, 3, true))->assertOk()->assertJsonPath('version', 3);
    $this->actingAs($other, 'web')->withSession(notificationPreferenceSession($other));
    $this->getJson($path)->assertOk()->assertJsonPath('version', 1)->assertJsonPath('categories.1.channels.1.enabled', true);
    $this->patchJson($path, notificationPreferenceBody($actor, 3, false))->assertConflict();
    config(['webpush.enabled' => false]);
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $this->getJson($path)->assertOk()->assertJsonPath('categories.1.channels.1', ['key' => 'browser_push', 'enabled' => true, 'configurable' => true, 'available' => false]);
    $this->patchJson($path, notificationPreferenceBody($actor, 3, false))->assertOk()->assertJsonPath('version', 4)->assertJsonPath('categories.1.channels.1.enabled', false);
    $this->patchJson($path, notificationPreferenceBody($actor, 4, true))->assertUnprocessable();
    $this->assertDatabaseCount('account_notification_preferences', 1);
    $this->assertDatabaseHas('account_notification_preferences', ['user_id' => $actor->id, 'version' => 4, 'export_push_enabled' => false]);
    $this->assertDatabaseCount('portal_push_subscriptions', 0);
});

it('offers an export category only when a scoped Team role actually permits export', function (): void {
    if (ProductProfile::TEAMS_MODE !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspace is not installed.');
    }
    $actor = User::factory()->create();
    $team = Team::create(['name' => 'Notification fixture team', 'active' => true]);
    $membership = TeamMembership::create(['team_id' => $team->id, 'user_id' => $actor->id, 'active' => true, 'team_admin' => false]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Fixture reader', 'active' => true]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $membership->id, 'team_role_id' => $role->id]);
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.activity.view']);
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $path = '/api/v1/account/notification-preferences';
    $this->getJson($path)->assertOk()->assertJsonCount(1, 'categories');
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.activity.export']);
    $this->getJson($path)->assertOk()->assertJsonCount(2, 'categories')->assertJsonPath('categories.1.key', 'export_jobs');
});

it('records a generic export-ready notice only for the requester and never retroactively sends optional push', function (): void {
    notificationPreferencePushConfiguration();
    $actor = notificationPreferenceActor();
    $other = notificationPreferenceActor();
    notificationPreferenceRegister($other, 'export-other');
    [$expiredRequest] = notificationPreferenceRegister($actor, 'expired-registration');
    DB::table('sessions')->where('id', $expiredRequest->session()->getId())->delete();
    [$exportId, $noticeId] = notificationPreferenceReadyExport($actor);
    $service = app(OperationsExports::class);
    $service->generate($exportId);
    $this->assertDatabaseCount('account_notices', 1);
    $this->assertDatabaseHas('account_notices', ['id' => $noticeId, 'user_id' => $actor->id, 'type' => 'account.export_ready']);
    $this->assertDatabaseHas('account_notice_export_sources', ['notice_id' => $noticeId, 'export_id' => $exportId, 'push_preference_version' => null]);
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $list = $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.type', 'account.export_ready')->assertJsonPath('items.0.id', $noticeId)->json();
    expect(json_encode($list))->not->toContain($exportId, 'source_export_id', 'encrypted_csv', 'scope_key');
    $this->actingAs($other, 'web')->withSession(notificationPreferenceSession($other));
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonCount(0, 'items');
    $this->postJson('/api/v1/account/notifications/'.$noticeId.'/read')->assertNotFound();
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    notificationPreferenceRegister($actor, 'new-device-after-export');
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, bool $test = false): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    app(PushSubscriptions::class)->deliverNotice($noticeId, $delivery);
    expect($delivery->calls)->toBe(0);
});

it('defaults new export push preferences on only for already enrolled eligible devices and preserves stored opt-outs', function (): void {
    notificationPreferencePushConfiguration();
    $actor = notificationPreferenceActor();
    [, $existingDevice] = notificationPreferenceRegister($actor, 'default-on');
    // The existing enrolled device is older than the export notice.
    usleep(2000);
    [$exportId, $noticeId] = notificationPreferenceReadyExport($actor);
    $this->assertDatabaseHas('account_notice_export_sources', ['notice_id' => $noticeId, 'export_id' => $exportId, 'push_preference_version' => 1]);
    $this->assertDatabaseCount('account_notification_preferences', 0);
    notificationPreferenceRegister($actor, 'late-device');
    $delivery = new class implements PushDelivery
    {
        public array $endpoints = [];

        public function send(array $subscription, array $credentials, bool $test = false): string
        {
            $this->endpoints[] = $subscription['endpoint'];

            return 'accepted';
        }
    };
    $push = app(PushSubscriptions::class);
    $push->deliverNotice($noticeId, $delivery);
    expect($delivery->endpoints)->toBe([$existingDevice['endpoint']]);
    $other = notificationPreferenceActor();
    notificationPreferenceRegister($other, 'legacy-disabled-device');
    DB::table('account_notification_preferences')->insert([
        'user_id' => $other->id, 'version' => 1, 'export_push_enabled' => false,
        'created_at' => now(), 'updated_at' => now(),
    ]);
    $this->actingAs($other, 'web')->withSession(notificationPreferenceSession($other));
    $this->getJson('/api/v1/account/notification-preferences')->assertOk()->assertJsonPath('categories.1.channels.1.enabled', false);
    [, $disabledNotice] = notificationPreferenceReadyExport($other);
    $this->assertDatabaseHas('account_notice_export_sources', ['notice_id' => $disabledNotice, 'push_preference_version' => null]);
    $push->deliverNotice($disabledNotice, $delivery);
    expect($delivery->endpoints)->toBe([$existingDevice['endpoint']]);
    $this->patchJson('/api/v1/account/notification-preferences', notificationPreferenceBody($other, 1, true))->assertOk()->assertJsonPath('version', 2);
    $push->deliverNotice($disabledNotice, $delivery);
    expect($delivery->endpoints)->toHaveCount(1);
});

it('deduplicates exact eligible export push and suppresses stale consent, revoked authority and expired source', function (): void {
    notificationPreferencePushConfiguration();
    $actor = notificationPreferenceActor();
    [$request, $subscription] = notificationPreferenceRegister($actor, 'export-opt-in');
    $other = notificationPreferenceActor();
    notificationPreferenceRegister($other, 'export-unrelated');
    $path = '/api/v1/account/notification-preferences';
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $this->patchJson($path, notificationPreferenceBody($actor, 1, true))->assertOk()->assertJsonPath('version', 2);
    [$firstExport, $firstNotice] = notificationPreferenceReadyExport($actor);
    $this->assertDatabaseHas('account_notice_export_sources', ['notice_id' => $firstNotice, 'export_id' => $firstExport, 'push_preference_version' => 2]);
    $delivery = new class implements PushDelivery
    {
        public array $endpoints = [];

        public function send(array $subscription, array $credentials, bool $test = false): string
        {
            $this->endpoints[] = $subscription['endpoint'];

            return 'accepted';
        }
    };
    $push = app(PushSubscriptions::class);
    $push->deliverNotice($firstNotice, $delivery);
    $push->deliverNotice($firstNotice, $delivery);
    $push->register($actor, $request, $subscription);
    $push->deliverNotice($firstNotice, $delivery);
    expect($delivery->endpoints)->toBe([$subscription['endpoint']]);

    [, $staleNotice] = notificationPreferenceReadyExport($actor);
    $this->patchJson($path, notificationPreferenceBody($actor, 2, false))->assertOk()->assertJsonPath('version', 3);
    $this->patchJson($path, notificationPreferenceBody($actor, 3, true))->assertOk()->assertJsonPath('version', 4);
    $push->deliverNotice($staleNotice, $delivery);
    expect($delivery->endpoints)->toHaveCount(1);
    [, $revokedNotice] = notificationPreferenceReadyExport($actor);
    $actor->revokePermissionTo('activity.export');
    $push->deliverNotice($revokedNotice, $delivery);
    expect($delivery->endpoints)->toHaveCount(1);
    $actor->givePermissionTo('activity.export');
    [$expiredExport, $expiredNotice] = notificationPreferenceReadyExport($actor);
    DB::table('portal_operations_exports')->where('id', $expiredExport)->update(['expires_at' => now()->subMinute()]);
    app(OperationsExports::class)->pruneExpired();
    $this->assertDatabaseMissing('account_notice_export_sources', ['notice_id' => $expiredNotice]);
    $this->assertDatabaseHas('account_notices', ['id' => $expiredNotice, 'type' => 'account.export_ready']);
    $push->deliverNotice($expiredNotice, $delivery);
    expect($delivery->endpoints)->toHaveCount(1);
});

it('preserves mandatory security delivery even when optional export push is disabled', function (): void {
    notificationPreferencePushConfiguration();
    $actor = notificationPreferenceActor();
    [, $subscription] = notificationPreferenceRegister($actor, 'mandatory-security');
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $path = '/api/v1/account/notification-preferences';
    $this->patchJson($path, notificationPreferenceBody($actor, 1, true))->assertOk();
    $this->patchJson($path, notificationPreferenceBody($actor, 2, false))->assertOk();
    $notice = (string) Str::uuid7();
    DB::table('account_notices')->insert(['id' => $notice, 'user_id' => $actor->id, 'type' => 'account.password_changed', 'created_at' => now(), 'read_at' => null]);
    $delivery = new class implements PushDelivery
    {
        public array $endpoints = [];

        public function send(array $subscription, array $credentials, bool $test = false): string
        {
            $this->endpoints[] = $subscription['endpoint'];

            return 'accepted';
        }
    };
    app(PushSubscriptions::class)->deliverNotice($notice, $delivery);
    expect($delivery->endpoints)->toBe([$subscription['endpoint']]);
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.type', 'account.password_changed');
});

it('keeps an export ready if its optional notice source cannot be written and leaves no orphan notice', function (): void {
    if (DB::getDriverName() !== 'sqlite') {
        $this->markTestSkipped('SQLite-specific savepoint fixture.');
    }
    $actor = notificationPreferenceActor();
    $service = app(OperationsExports::class);
    $receipt = $service->enqueue($actor, 'activity', null, ['scope' => 'app'], ['time']);
    DB::unprepared("CREATE TRIGGER fixture_export_notice_failure BEFORE INSERT ON account_notice_export_sources BEGIN SELECT RAISE(ABORT, 'synthetic source failure'); END");
    try {
        $service->generate($receipt['id']);
        $this->assertDatabaseHas('portal_operations_exports', ['id' => $receipt['id'], 'state' => 'ready']);
        $this->assertDatabaseCount('account_notices', 0);
        $this->assertDatabaseCount('account_notice_export_sources', 0);
    } finally {
        DB::unprepared('DROP TRIGGER fixture_export_notice_failure');
    }
});

it('lets an account revoke retained export consent after losing the capability without exposing a scope', function (): void {
    notificationPreferencePushConfiguration();
    $actor = notificationPreferenceActor();
    $path = '/api/v1/account/notification-preferences';
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $this->patchJson($path, notificationPreferenceBody($actor, 1, true))->assertOk()->assertJsonPath('version', 2);
    $actor->revokePermissionTo('activity.export');
    $this->getJson($path)->assertOk()->assertJsonPath('categories.1.channels.1', [
        'key' => 'browser_push', 'enabled' => true, 'configurable' => true, 'available' => false,
    ]);
    $this->patchJson($path, notificationPreferenceBody($actor, 2, true))->assertForbidden();
    $this->patchJson($path, notificationPreferenceBody($actor, 2, false))->assertOk()->assertJsonPath('version', 3)->assertJsonCount(1, 'categories');
    $actor->givePermissionTo('activity.export');
    $this->getJson($path)->assertOk()->assertJsonPath('categories.1.channels.1.enabled', false);
});

it('does not revive an old export push after an authority or operations policy generation changes', function (): void {
    notificationPreferencePushConfiguration();
    $actor = notificationPreferenceActor();
    notificationPreferenceRegister($actor, 'old-revision');
    $path = '/api/v1/account/notification-preferences';
    $this->actingAs($actor, 'web')->withSession(notificationPreferenceSession($actor));
    $this->patchJson($path, notificationPreferenceBody($actor, 1, true))->assertOk();
    [, $staleAccessNotice] = notificationPreferenceReadyExport($actor);
    $actor->increment('access_revision');
    notificationPreferenceRegister($actor, 'new-revision');
    [, $stalePolicyNotice] = notificationPreferenceReadyExport($actor);
    DB::table('portal_settings_revisions')->where('domain', 'operations')->increment('version');
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, bool $test = false): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    $push = app(PushSubscriptions::class);
    $push->deliverNotice($staleAccessNotice, $delivery);
    $push->deliverNotice($stalePolicyNotice, $delivery);
    expect($delivery->calls)->toBe(0);
    [, $freshNotice] = notificationPreferenceReadyExport($actor);
    $push->deliverNotice($freshNotice, $delivery);
    expect($delivery->calls)->toBe(1);
});
