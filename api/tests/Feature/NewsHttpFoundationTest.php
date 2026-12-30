<?php

use App\Auth\PortalSession;
use App\Auth\PortalUrl;
use App\Inbox\Push\NewsNoticeDelivery;
use App\Inbox\Push\PushDelivery;
use App\Inbox\Push\PushSubscriptions;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\News\NewsDeploymentReadiness;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;

uses(RefreshDatabase::class);

final class HttpSyntheticNewsReadiness implements NewsDeploymentReadiness
{
    public function available(): bool
    {
        return true;
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void {}
}

function httpNewsLogin(object $test, User $actor): void
{
    $test->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
}

test('default News HTTP endpoints stay unavailable and explicit registration does not grant roles or enable add-on', function () {
    setForceMfaFixture(false);
    $actor = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    httpNewsLogin($this, $actor);
    $this->getJson('/api/v1/news')->assertNotFound()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', app(PortalUrl::class)::header());
    $this->getJson('/api/v1/settings/modules/news')->assertNotFound();
    $this->artisan('app:news:register-permissions')->assertExitCode(1);
    $this->artisan('app:news:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $keys = app(AddonPermissions::class)->application(AddonKey::News);
    expect(DB::table('role_has_permissions')->whereIn('permission_id', DB::table('permissions')->whereIn('name', $keys)->select('id'))->count())->toBe(0);
    expect(array_intersect($keys, $actor->fresh()->getAllPermissions()->pluck('name')->all()))->toBe([]);
    $this->getJson('/api/v1/news')->assertNotFound();
    $this->getJson('/api/v1/settings/modules/news')->assertForbidden();
});

test('synthetic ready News HTTP vertical slice reviews activation and publish before exact scoped reading', function () {
    setForceMfaFixture(false);
    config(['webpush.enabled' => false]);
    Queue::fake();
    $this->artisan('app:news:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $actor = User::factory()->create();
    $actor->givePermissionTo([
        PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.manage', 'settings.announcements.activate',
        'announcements.view', 'announcements.manage', 'announcements.publish', 'announcements.archive', 'announcements.delivery.view', 'modules.view',
    ]);
    httpNewsLogin($this, $actor);
    $this->getJson('/api/v1/settings/modules/news')->assertOk()->assertJsonPath('enabled', false)->assertJsonPath('version', 1);
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.0.state', 'disabled');
    $activation = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $activation])->assertOk()->assertJsonPath('enabled', true)->assertJsonPath('policy_version', 2);
    $settings = ['version' => 2, 'default_expiry_days' => 45, 'archive_retention_days' => 180];
    $token = $this->postJson('/api/v1/settings/modules/news/review', $settings)->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/settings/modules/news/commit', [...$settings, 'review_token' => $token])->assertOk()->assertJsonPath('version', 3)->assertJsonPath('default_expiry_days', 45);
    $this->getJson('/api/v1/news/manage/options')->assertOk()->assertJsonPath('policy_version', 3)->assertJsonPath('default_expiry_days', 45)->assertJsonPath('can_create', true)->assertJsonPath('can_publish', true);
    $draft = ['policy_version' => 3, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'HTTP synthetic', 'body_markdown' => 'Safe fixture', 'expiry_days' => 45, 'pinned' => false];
    $id = $this->postJson('/api/v1/news/manage', $draft)->assertCreated()->assertJsonPath('status', 'draft')->json('id');
    $this->getJson('/api/v1/news/manage')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', app(PortalUrl::class)::header())->assertJsonPath('data.0.id', $id);
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    $review = $this->postJson('/api/v1/news/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 3, 'review_token' => $review])->assertOk()->assertJsonPath('status', 'published');
    $this->getJson('/api/v1/news/'.$id)->assertOk()->assertJsonPath('body_markdown', 'Safe fixture');
    $this->getJson('/api/v1/news/dashboard')->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.unread', true)->assertJsonMissingPath('data.0.body_markdown');
    $this->getJson('/api/v1/news/manage/'.$id.'/delivery')->assertOk()->assertJsonPath('eligible', 1)->assertJsonPath('inboxCreated', 1)->assertJsonPath('skipped', 1)->assertJsonMissingPath('user_id');
    $notice = DB::table('portal_news_notice_sources')->where('announcement_id', $id)->first();
    expect($notice)->not->toBeNull();
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.type', 'account.news_published')->assertJsonPath('items.0.news_available', true)->assertJsonPath('items.0.news_announcement_id', $id)->assertJsonMissingPath('items.0.body_markdown');
    $this->getJson('/api/v1/news?unread=1')->assertOk()->assertJsonPath('data.0.id', $id);
    $this->postJson('/api/v1/news/read', ['ids' => [$id]])->assertNoContent();
    $this->getJson('/api/v1/news?unread=1')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/news/dashboard')->assertOk()->assertJsonPath('data.0.unread', false);
    expect(DB::table('portal_news_events')->where('announcement_id', $id)->where('action', 'published')->count())->toBe(1);

    $this->getJson('/api/v1/news?search=missing')->assertOk()->assertJsonCount(0, 'data');
    $archive = $this->postJson('/api/v1/news/manage/'.$id.'/archive/review', ['revision' => 2, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/archive/commit', ['revision' => 2, 'policy_version' => 3, 'review_token' => $archive])->assertOk()->assertJsonPath('status', 'archived');
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    expect(DB::table('portal_announcement_recipients')->where('announcement_id', $id)->count())->toBe(1);
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.news_available', false)->assertJsonMissingPath('items.0.news_announcement_id');
    expect(DB::table('portal_news_events')->where('announcement_id', $id)->where('action', 'archived')->count())->toBe(1);
});

function httpSyntheticNewsTeam(User $actor, array $keys, bool $admin = false): string
{
    $team = (string) Str::uuid7();
    $membership = (string) Str::uuid7();
    $role = (string) Str::uuid7();
    DB::table('teams')->insert(['id' => $team, 'name' => 'Synthetic HTTP team', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_memberships')->insert(['id' => $membership, 'team_id' => $team, 'user_id' => $actor->id, 'active' => true, 'team_admin' => $admin, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_roles')->insert(['id' => $role, 'team_id' => $team, 'name' => 'Synthetic HTTP role', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team, 'membership_id' => $membership, 'team_role_id' => $role, 'created_at' => now(), 'updated_at' => now()]);
    foreach ($keys as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team, 'team_role_id' => $role, 'permission_key' => $key]);
    }

    return $team;
}

test('workspace HTTP route uses the announcement id, exact own membership and capability', function () {
    if (ProductProfile::TEAMS_MODE !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Workspace routes are unavailable in SingleWorkspace mode.');
    }
    setForceMfaFixture(false);
    app()->instance(NewsDeploymentReadiness::class, new HttpSyntheticNewsReadiness);
    $this->artisan('app:news:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $admin = User::factory()->create();
    $admin->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.activate']);
    httpNewsLogin($this, $admin);
    $token = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $token])->assertOk();
    $member = User::factory()->create();
    $foreign = User::factory()->create();
    $teamA = httpSyntheticNewsTeam($member, ['team.announcements.view', 'team.announcements.manage', 'team.announcements.publish'], true);
    $teamB = httpSyntheticNewsTeam($foreign, ['team.announcements.view']);
    $otherTeams = [];
    for ($index = 0; $index < 53; $index++) {
        $id = (string) Str::uuid7();
        $otherTeams[] = $id;
        DB::table('teams')->insert(['id' => $id, 'name' => sprintf('Audience %02d', $index), 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }
    $admin->givePermissionTo(['announcements.view', 'announcements.manage']);
    httpNewsLogin($this, $admin->refresh());
    $this->getJson('/api/v1/news/manage/options')->assertOk()->assertJsonCount(50, 'data')->assertJsonPath('has_more', true);
    $this->getJson('/api/v1/news/manage/options?page=2&selected='.$otherTeams[0])->assertOk()->assertJsonPath('has_more', false)->assertJsonPath('selected.0.id', $otherTeams[0]);
    $this->getJson('/api/v1/news/manage/options?search=Audience+52')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $otherTeams[52]);
    httpNewsLogin($this, $member);
    $path = '/api/v1/workspace/'.$teamA.'/news';
    $this->getJson($path.'/manage/options?selected='.$teamB)->assertOk()->assertJsonCount(0, 'selected')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $teamA);
    $input = ['policy_version' => 2, 'scope_kind' => 'teams', 'team_ids' => [$teamA], 'title' => 'Own team', 'body_markdown' => 'Team HTTP fixture', 'expiry_days' => 30, 'pinned' => false];
    $this->postJson($path.'/manage', [...$input, 'team_ids' => [$teamB]])->assertNotFound();
    $id = $this->postJson($path.'/manage', $input)->assertCreated()->json('id');
    $this->getJson($path.'/manage/'.$id)->assertOk()->assertJsonPath('id', $id);
    $token = $this->postJson($path.'/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 2])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 2, 'review_token' => $token])->assertOk();
    $this->getJson($path.'/'.$id)->assertOk()->assertJsonPath('scope.teamId', $teamA);
    httpNewsLogin($this, $foreign);
    $this->getJson('/api/v1/workspace/'.$teamB.'/news/'.$id)->assertNotFound();
    $this->getJson($path.'/'.$id)->assertNotFound();
});

test('optional News push requires current device and category consent and is suppressed after opt-out or archive', function () {
    setForceMfaFixture(false);
    Queue::fake();
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'webpush.enabled' => true, 'webpush.subject' => 'mailto:fixture@example.test', 'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
    $this->artisan('app:news:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.activate', 'settings.announcements.manage', 'announcements.view', 'announcements.manage', 'announcements.publish', 'announcements.archive', 'announcements.delivery.view']);
    httpNewsLogin($this, $actor);
    $token = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $token])->assertOk();
    $settings = ['version' => 2, 'default_expiry_days' => 30, 'archive_retention_days' => 180, 'push_enabled' => true];
    $token = $this->postJson('/api/v1/settings/modules/news/review', $settings)->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/settings/modules/news/commit', [...$settings, 'review_token' => $token])->assertOk()->assertJsonPath('push_enabled', true);
    $pref = '/api/v1/account/notification-preferences';
    $preferences = $this->getJson($pref)->assertOk()->json();
    expect(collect($preferences['categories'])->firstWhere('key', 'announcements')['channels'][1]['enabled'])->toBeFalse();
    $this->patchJson($pref, ['account_id' => (string) $actor->id, 'version' => $preferences['version'], 'changes' => [['category' => 'announcements', 'channel' => 'browser_push', 'enabled' => true]]])->assertOk();
    $actor->refresh();
    $sessionId = Str::random(40);
    DB::table('sessions')->insert(['id' => $sessionId, 'user_id' => $actor->id, 'payload' => '', 'last_activity' => now()->timestamp]);
    $deviceRequest = Request::create('/synthetic-device');
    $session = new Store('news-http-synthetic', new ArraySessionHandler(120), $sessionId);
    $session->start();
    $session->put('portal.credential_proof', app(PortalSession::class)->credentialFingerprint($actor));
    $deviceRequest->setLaravelSession($session);
    app(PushSubscriptions::class)->register($actor, $deviceRequest, [
        'endpoint' => 'https://fcm.googleapis.com/fcm/send/news-fixture', 'keys' => ['p256dh' => $keys['publicKey'], 'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=')],
    ]);
    $this->travel(2)->seconds();
    $draft = ['policy_version' => 3, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'Push fixture', 'body_markdown' => 'Private synthetic body', 'expiry_days' => 30, 'pinned' => false];
    $id = $this->postJson('/api/v1/news/manage', $draft)->assertCreated()->json('id');
    $review = $this->postJson('/api/v1/news/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 3, 'review_token' => $review])->assertOk();
    $notice = DB::table('portal_news_notice_sources')->where('announcement_id', $id)->first();
    expect($notice->push_preference_version)->not->toBeNull();
    expect(app(NewsNoticeDelivery::class)->allowed($actor->fresh(), $notice->notice_id))->toBeTrue();
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, bool $test = false): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    expect($delivery->calls)->toBe(1);
    $this->getJson('/api/v1/news/manage/'.$id.'/delivery')->assertOk()->assertJsonPath('accepted', 1)->assertJsonPath('pending', 0)->assertJsonPath('failed', 0);
    $preferences = $this->getJson($pref)->assertOk()->json();
    $this->patchJson($pref, ['account_id' => (string) $actor->id, 'version' => $preferences['version'], 'changes' => [['category' => 'announcements', 'channel' => 'browser_push', 'enabled' => false]]])->assertOk();
    expect(app(NewsNoticeDelivery::class)->allowed($actor->fresh(), $notice->notice_id))->toBeFalse();
    $review = $this->postJson('/api/v1/news/manage/'.$id.'/archive/review', ['revision' => 2, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/archive/commit', ['revision' => 2, 'policy_version' => 3, 'review_token' => $review])->assertOk();
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    expect($delivery->calls)->toBe(1);
});
