<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Jobs\SendAccountNoticePush;
use App\Models\User;
use App\Services\Announcements\AnnouncementDeploymentReadiness;
use App\Services\Announcements\AnnouncementNoticeAccess;
use App\Services\Auth\PortalSession;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Notifications\Push\AnnouncementNoticeDelivery;
use App\Services\Notifications\Push\ForegroundNoticeDelivery;
use App\Services\Notifications\Push\NativeNoticeContent;
use App\Services\Notifications\Push\PushDelivery;
use App\Services\Notifications\PushSubscriptions;
use App\Services\Operations\OperationsExports;
use App\Support\Installation\ProductProfile;
use App\Support\PortalUrl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;

uses(RefreshDatabase::class);

final class HttpSyntheticAnnouncementReadiness implements AnnouncementDeploymentReadiness
{
    public function available(): bool
    {
        return true;
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void {}
}

function httpAnnouncementLogin(object $test, User $actor): void
{
    $test->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
}

test('announcement API errors and non-routed web paths carry private no-store', function () {
    $this->getJson('/api/v1/news')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    foreach (['/announcements', '/announcements/manage', '/news', '/news/manage', '/settings/modules/announcements', '/settings/modules/news', '/workspace/'.Str::uuid7().'/announcements', '/workspace/'.Str::uuid7().'/news'] as $path) {
        $this->getJson($path)->assertNotFound()->assertHeader('Cache-Control', 'no-store, private');
    }
});

test('default News HTTP endpoints stay unavailable and explicit registration does not grant roles or enable add-on', function () {
    setForceMfaFixture(false);
    $actor = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    httpAnnouncementLogin($this, $actor);
    $this->getJson('/api/v1/news')->assertNotFound()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', app(PortalUrl::class)::header());
    $this->getJson('/api/v1/settings/modules/news')->assertNotFound();
    $this->artisan('announcements:register-permissions')->assertExitCode(1);
    $this->artisan('announcements:register-permissions', ['--confirm' => true])->assertExitCode(0);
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
    $this->artisan('announcements:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $actor = User::factory()->create();
    $actor->givePermissionTo([
        PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.manage', 'settings.announcements.activate',
        'announcements.view', 'announcements.manage', 'announcements.publish', 'announcements.archive', 'announcements.delivery.view', 'modules.view',
    ]);
    httpAnnouncementLogin($this, $actor);
    $this->getJson('/api/v1/settings/modules/news')->assertOk()->assertJsonPath('enabled', false)->assertJsonPath('version', 1);
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.0.state', 'disabled');
    $activation = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $activation])->assertOk()->assertJsonPath('enabled', true)->assertJsonPath('policy_version', 2);
    $settings = ['version' => 2, 'default_expiry_days' => 45, 'archive_retention_days' => 180];
    $token = $this->postJson('/api/v1/settings/modules/news/review', $settings)->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/settings/modules/news/commit', [...$settings, 'review_token' => $token])->assertOk()->assertJsonPath('version', 3)->assertJsonPath('default_expiry_days', 45);
    $this->getJson('/api/v1/news/manage/options')->assertOk()->assertJsonPath('policy_version', 3)->assertJsonPath('default_expiry_days', 45)->assertJsonPath('can_create', true)->assertJsonPath('can_publish', true);
    $this->getJson('/api/v1/news/dashboard')->assertOk()->assertJsonCount(0, 'data');
    $draft = ['policy_version' => 3, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'HTTP synthetic', 'body_markdown' => 'Safe fixture', 'expiry_days' => 45, 'pinned' => false, 'notify_recipients' => true];
    $id = $this->postJson('/api/v1/news/manage', $draft)->assertCreated()->assertJsonPath('status', 'draft')->json('id');
    $this->getJson('/api/v1/news/manage')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', app(PortalUrl::class)::header())->assertJsonPath('data.0.id', $id);
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    $review = $this->postJson('/api/v1/news/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 3, 'review_token' => $review])->assertOk()->assertJsonPath('status', 'published');
    $this->getJson('/api/v1/news/'.$id)->assertOk()->assertJsonPath('body_markdown', 'Safe fixture')->assertJsonPath('reader_count', 0)->assertJsonPath('publish_generation', 1);
    $this->getJson('/api/v1/news/manage/'.$id)->assertOk()->assertJsonPath('reader_count', 0)->assertJsonPath('capabilities.canViewReaders', false);
    $this->getJson('/api/v1/news/manage/'.$id.'/readers')->assertNotFound();
    expect(DB::table('announcement_recipients')->whereNotNull('first_read_at')->count())->toBe(0);
    $this->postJson('/api/v1/news/'.$id.'/read-receipt', ['publish_generation' => 1])->assertNoContent();
    $first = DB::table('announcement_recipients')->whereNotNull('first_read_at')->value('first_read_at');
    $this->travel(10)->seconds();
    $this->postJson('/api/v1/news/'.$id.'/read-receipt', ['publish_generation' => 1])->assertNoContent();
    expect(DB::table('announcement_recipients')->whereNotNull('first_read_at')->count())->toBe(1)
        ->and(DB::table('announcement_recipients')->whereNotNull('first_read_at')->value('first_read_at'))->toBe($first);
    $this->getJson('/api/v1/news/'.$id)->assertOk()->assertJsonPath('reader_count', 1);
    $actor->givePermissionTo('announcements.readers.view');
    httpAnnouncementLogin($this, $actor->refresh());
    $this->getJson('/api/v1/news/manage/'.$id.'/readers')->assertOk()->assertJsonPath('total', 1)
        ->assertJsonPath('data.0.name', $actor->name)->assertJsonStructure(['data' => [['name', 'first_read_at']]])
        ->assertJsonMissingPath('data.0.user_id')->assertJsonMissingPath('data.0.email');
    setRuntimeFixture('operations', ['exports_enabled' => true]);
    $exportPath = '/api/v1/news/manage/'.$id.'/readers/exports';
    $this->postJson($exportPath, ['format' => 'csv'])->assertForbidden();
    $readerQueries = function () use ($id): array {
        DB::flushQueryLog();
        DB::enableQueryLog();
        try {
            $this->getJson('/api/v1/news/manage/'.$id.'/readers')->assertOk()->assertJsonPath('total', 1);

            return DB::getQueryLog();
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    };
    $operationsReads = fn (array $queries): int => collect($queries)->filter(fn (array $query): bool => str_contains(strtolower($query['query']), 'settings') && in_array('operations', $query['bindings'], true))->count();
    $readerOnly = $readerQueries();
    $actor->givePermissionTo('announcements.readers.export');
    httpAnnouncementLogin($this, $actor->refresh());
    $this->getJson('/api/v1/news/manage/'.$id)->assertOk()->assertJsonPath('capabilities.canExportReaders', true);
    expect($operationsReads($readerQueries()))->toBe($operationsReads($readerOnly));
    $this->getJson('/api/v1/account/notification-preferences')->assertOk()->assertJsonFragment(['key' => 'export_jobs']);
    $export = $this->postJson($exportPath, ['format' => 'csv'])->assertAccepted()->assertJsonPath('state', 'queued')->json('id');
    $this->getJson($exportPath.'/'.$export)->assertOk()->assertJsonPath('state', 'queued');
    app(OperationsExports::class)->generate($export);
    $this->getJson($exportPath.'/'.$export)->assertOk()->assertJsonPath('state', 'ready');
    $exportNotice = DB::table('export_notice_sources')->where('export_id', $export)->value('notice_id');
    expect($exportNotice)->not->toBeNull();
    $item = collect($this->getJson('/api/v1/account/notifications')->assertOk()->json('items'))->firstWhere('id', $exportNotice);
    expect($item['export_feature'])->toBe('announcements.readers')->and($item['export_format'])->toBe('csv');
    $download = $this->get('/api/v1/account/notifications/'.$exportNotice.'/download')->assertOk();
    expect($download->headers->get('Content-Disposition'))->toContain('announcements-readers-')->toContain($id);
    expect($download->getContent())->toContain('announcement_title')->toContain('HTTP synthetic')->toContain($actor->name)->not->toContain($actor->email);
    $this->getJson('/api/v1/news/manage/'.Str::uuid7().'/readers/exports/'.$export)->assertNotFound();
    $xlsx = $this->postJson($exportPath, ['format' => 'xlsx'])->assertAccepted()->json('id');
    app(OperationsExports::class)->generate($xlsx);
    $xlsxNotice = DB::table('export_notice_sources')->where('export_id', $xlsx)->value('notice_id');
    $xlsxDownload = $this->get('/api/v1/account/notifications/'.$xlsxNotice.'/download')->assertOk();
    expect($xlsxDownload->headers->get('Content-Disposition'))->toContain($id)->toEndWith('.xlsx"');
    expect($xlsxDownload->getContent())->toStartWith("PK\x03\x04");
    DB::table('account_notices')->where('id', $xlsxNotice)->delete();

    $actor->revokePermissionTo('announcements.readers.export');
    httpAnnouncementLogin($this, $actor->refresh());
    $this->getJson($exportPath.'/'.$export)->assertForbidden();
    $this->getJson('/api/v1/account/notifications/'.$exportNotice.'/download')->assertForbidden();
    $item = collect($this->getJson('/api/v1/account/notifications')->assertOk()->json('items'))->firstWhere('id', $exportNotice);
    expect($item['download_available'])->toBeFalse()->and($item)->not->toHaveKey('export_feature')->not->toHaveKey('export_format');
    // Remove the export fixture only: later legacy notice assertions concern publication.
    DB::table('account_notices')->where('id', $exportNotice)->delete();
    $actor->revokePermissionTo('announcements.readers.view');
    httpAnnouncementLogin($this, $actor->refresh());
    $this->getJson('/api/v1/news/manage/'.$id.'/readers')->assertNotFound();
    $this->getJson('/api/v1/news/manage/'.$id)->assertOk()->assertJsonPath('capabilities.canViewReaders', false);
    $this->travelBack();
    $this->getJson('/api/v1/news/dashboard')->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.unread', true)->assertJsonMissingPath('data.0.body_markdown');
    $this->getJson('/api/v1/news/manage/'.$id.'/delivery')->assertOk()->assertJsonPath('eligible', 1)->assertJsonPath('inboxCreated', 1)->assertJsonPath('skipped', 1)->assertJsonMissingPath('user_id');
    $notice = DB::table('announcement_notice_sources')->where('announcement_id', $id)->first();
    expect($notice)->not->toBeNull();
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.type', 'account.news_published')->assertJsonPath('items.0.news_available', true)->assertJsonPath('items.0.news_announcement_id', $id)->assertJsonPath('items.0.news_title', 'HTTP synthetic')->assertJsonPath('items.0.news_scope_kind', 'global')->assertJsonStructure(['items' => [['news_expires_at']]])->assertJsonMissingPath('items.0.body_markdown');
    expect(app(AnnouncementNoticeAccess::class)->destination($actor, $notice->notice_id))->toBe(['news_announcement_id' => $id, 'news_team_id' => null]);
    $expiryBefore = DB::table('announcements')->where('id', $id)->value('expires_at');
    DB::table('announcements')->where('id', $id)->update(['expires_at' => now()->subSecond()]);
    expect(app(AnnouncementNoticeAccess::class)->inboxPresentations($actor, [$notice->notice_id]))->toBe([]);
    DB::table('announcements')->where('id', $id)->update(['expires_at' => $expiryBefore]);

    $actor->revokePermissionTo('announcements.view');
    httpAnnouncementLogin($this, $actor->refresh());
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.news_available', false)->assertJsonMissingPath('items.0.news_title')->assertJsonMissingPath('items.0.news_scope_kind')->assertJsonMissingPath('items.0.news_expires_at');
    $actor->givePermissionTo('announcements.view');
    httpAnnouncementLogin($this, $actor->refresh());
    $this->getJson('/api/v1/news?unread=1')->assertOk()->assertJsonPath('data.0.id', $id);
    $this->postJson('/api/v1/news/read', ['ids' => [$id]])->assertNoContent();
    $this->getJson('/api/v1/news?unread=1')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/news/dashboard')->assertOk()->assertJsonPath('data.0.unread', false);
    expect(DB::table('activity_log')->where('log_name', 'news')->where('target_ref', $id)->where('event', 'published')->count())->toBe(1);

    $this->getJson('/api/v1/news?search=missing')->assertOk()->assertJsonCount(0, 'data');
    $archive = $this->postJson('/api/v1/news/manage/'.$id.'/archive/review', ['revision' => 2, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/archive/commit', ['revision' => 2, 'policy_version' => 3, 'review_token' => $archive])->assertOk()->assertJsonPath('status', 'archived');
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    $this->postJson('/api/v1/news/'.$id.'/read-receipt', ['publish_generation' => 1])->assertNotFound();
    expect(DB::table('announcement_recipients')->where('announcement_id', $id)->count())->toBe(1);
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.news_available', false)->assertJsonMissingPath('items.0.news_announcement_id')->assertJsonMissingPath('items.0.news_title')->assertJsonMissingPath('items.0.news_scope_kind')->assertJsonMissingPath('items.0.news_expires_at');
    expect(DB::table('activity_log')->where('log_name', 'news')->where('target_ref', $id)->where('event', 'archived')->count())->toBe(1);

    $silent = [...$draft, 'title' => 'Silent publication'];
    $silent['notify_recipients'] = false;
    $silentId = $this->postJson('/api/v1/news/manage', $silent)->assertCreated()->json('id');
    $this->getJson('/api/v1/news/manage/'.$silentId)->assertOk()->assertJsonPath('notify_recipients', false);
    $token = $this->postJson('/api/v1/news/manage/'.$silentId.'/publish/review', ['revision' => 1, 'policy_version' => 3])->assertOk()
        ->assertJsonPath('notifyRecipients', false)->assertJsonPath('eligibleAccounts', 1)->assertJsonPath('notificationAccounts', 0)->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$silentId.'/publish/commit', ['revision' => 1, 'policy_version' => 3, 'review_token' => $token])->assertOk();
    $this->getJson('/api/v1/news/dashboard')->assertOk()->assertJsonPath('data.0.id', $silentId)->assertJsonPath('data.0.unread', false);
    $this->getJson('/api/v1/news/manage/'.$silentId.'/delivery')->assertOk()->assertJsonPath('eligible', 1)->assertJsonPath('inboxCreated', 0)->assertJsonPath('skipped', 1);
    expect(DB::table('announcement_notice_sources')->where('announcement_id', $silentId)->count())->toBe(0);
    $this->patchJson('/api/v1/news/manage/'.$silentId, [...$silent, 'revision' => 2, 'notify_recipients' => true])->assertConflict();
    expect(DB::table('announcement_notice_sources')->where('announcement_id', $silentId)->count())->toBe(0);

});

function httpSyntheticAnnouncementTeam(User $actor, array $keys, bool $admin = false): string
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
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Workspace routes are unavailable in SingleWorkspace mode.');
    }
    setForceMfaFixture(false);
    app()->instance(AnnouncementDeploymentReadiness::class, new HttpSyntheticAnnouncementReadiness);
    $this->artisan('announcements:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $admin = User::factory()->create();
    $admin->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.activate']);
    httpAnnouncementLogin($this, $admin);
    $token = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $token])->assertOk();
    $member = User::factory()->create();
    $foreign = User::factory()->create();
    $teamA = httpSyntheticAnnouncementTeam($member, ['team.announcements.view', 'team.announcements.manage', 'team.announcements.publish', 'team.announcements.readers.view', 'team.announcements.delivery.view'], true);
    $teamB = httpSyntheticAnnouncementTeam($foreign, ['team.announcements.view', 'team.announcements.manage', 'team.announcements.readers.view'], true);
    $otherTeams = [];
    for ($index = 0; $index < 53; $index++) {
        $id = (string) Str::uuid7();
        $otherTeams[] = $id;
        DB::table('teams')->insert(['id' => $id, 'name' => sprintf('Audience %02d', $index), 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }
    $admin->givePermissionTo(['announcements.view', 'announcements.manage']);
    httpAnnouncementLogin($this, $admin->refresh());
    $this->getJson('/api/v1/news/manage/options')->assertOk()->assertJsonCount(50, 'data')->assertJsonPath('has_more', true);
    $this->getJson('/api/v1/news/manage/options?page=2&selected='.$otherTeams[0])->assertOk()->assertJsonPath('has_more', false)->assertJsonPath('selected.0.id', $otherTeams[0]);
    $this->getJson('/api/v1/news/manage/options?search=Audience+52')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $otherTeams[52]);
    httpAnnouncementLogin($this, $member);
    $path = '/api/v1/workspace/'.$teamA.'/news';
    $this->getJson($path.'/manage/options?selected='.$teamB)->assertOk()->assertJsonCount(0, 'selected')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $teamA);
    $input = ['policy_version' => 2, 'scope_kind' => 'teams', 'team_ids' => [$teamA], 'title' => 'Own team', 'body_markdown' => 'Team HTTP fixture', 'expiry_days' => 30, 'pinned' => false, 'notify_recipients' => true];
    $this->postJson($path.'/manage', [...$input, 'team_ids' => [$teamB]])->assertNotFound();
    $id = $this->postJson($path.'/manage', $input)->assertCreated()->json('id');
    $this->getJson($path.'/manage/'.$id)->assertOk()->assertJsonPath('id', $id);
    $token = $this->postJson($path.'/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 2])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 2, 'review_token' => $token])->assertOk();
    $this->getJson($path.'/'.$id)->assertOk()->assertJsonPath('scope.teamId', $teamA)->assertJsonPath('reader_count', 0);
    $this->postJson($path.'/'.$id.'/read-receipt', ['publish_generation' => 1])->assertNoContent();
    $this->getJson($path.'/manage/'.$id.'/readers')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.name', $member->name);
    DB::flushQueryLog();
    DB::enableQueryLog();
    try {
        $this->getJson($path.'/manage/'.$id.'/readers')->assertOk()->assertJsonPath('total', 1)->assertJsonMissingPath('data.0.user_id');
        $this->getJson($path.'/manage/'.$id.'/delivery')->assertOk()->assertJsonPath('eligible', 1)->assertJsonMissingPath('user_id');
        $queries = DB::getQueryLog();
    } finally {
        DB::disableQueryLog();
        DB::flushQueryLog();
    }
    // Scope verification remains in the reader query; only the separate label projection is absent.
    expect(collect($queries)->contains(fn (array $query): bool => str_starts_with(strtolower($query['query']), 'select "team_id" from "announcement_teams"')))->toBeFalse();
    $noticeId = DB::table('announcement_notice_sources')->where('announcement_id', $id)->where('user_id', $member->id)->value('notice_id');
    expect($noticeId)->not->toBeNull();
    $access = app(AnnouncementNoticeAccess::class);
    expect($access->inboxPresentations($member, [$noticeId])[$noticeId]['news_title'])->toBe('Own team')
        ->and($access->inboxPresentations($member, [$noticeId])[$noticeId]['news_scope_kind'])->toBe('teams')
        ->and($access->inboxPresentations($foreign, [$noticeId]))->toBe([]);
    httpAnnouncementLogin($this, $foreign);
    $this->getJson('/api/v1/workspace/'.$teamB.'/news/'.$id)->assertNotFound();
    $this->postJson('/api/v1/workspace/'.$teamB.'/news/'.$id.'/read-receipt', ['publish_generation' => 1])->assertNotFound();
    $this->getJson('/api/v1/workspace/'.$teamB.'/news/manage/'.$id.'/readers')->assertNotFound();
    $this->getJson('/api/v1/workspace/'.$teamB.'/news/manage/'.$id.'/delivery')->assertNotFound();
    $this->getJson($path.'/manage/'.$id.'/readers')->assertNotFound();
    expect(DB::table('announcement_recipients')->whereNotNull('first_read_at')->count())->toBe(1);
    $this->getJson($path.'/'.$id)->assertNotFound();
});

test('optional News push requires current device and category consent and is suppressed after opt-out or archive', function () {
    setForceMfaFixture(false);
    Queue::fake();
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'webpush.enabled' => true, 'webpush.subject' => 'mailto:fixture@example.test', 'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);
    $this->artisan('announcements:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.activate', 'settings.announcements.manage', 'announcements.view', 'announcements.manage', 'announcements.publish', 'announcements.archive', 'announcements.delivery.view']);
    httpAnnouncementLogin($this, $actor);
    $token = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $token])->assertOk();
    $settings = ['version' => 2, 'default_expiry_days' => 30, 'archive_retention_days' => 180, 'push_enabled' => true];
    $token = $this->postJson('/api/v1/settings/modules/news/review', $settings)->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/settings/modules/news/commit', [...$settings, 'review_token' => $token])->assertOk()->assertJsonPath('push_enabled', true);
    $pref = '/api/v1/account/notification-preferences';
    $preferences = $this->getJson($pref)->assertOk()->json();
    expect(collect($preferences['categories'])->firstWhere('key', 'announcements')['channels'][1]['enabled'])->toBeTrue();
    $this->assertDatabaseMissing('user_preferences', ['user_id' => $actor->id]);
    $this->patchJson($pref, ['account_id' => (string) $actor->id, 'version' => $preferences['version'], 'changes' => [['category' => 'announcements', 'channel' => 'browser_push', 'enabled' => false]]])->assertOk();
    // First row from the Announcements category must not suppress default-on Chat.
    $this->assertDatabaseHas('user_preferences', ['user_id' => $actor->id, 'chat_push_enabled' => true, 'news_push_enabled' => false]);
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
    $draft = ['policy_version' => 3, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'Push fixture', 'body_markdown' => 'Private synthetic body', 'expiry_days' => 30, 'pinned' => false, 'notify_recipients' => true];
    $id = $this->postJson('/api/v1/news/manage', $draft)->assertCreated()->json('id');
    $review = $this->postJson('/api/v1/news/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 3, 'review_token' => $review])->assertOk();
    $notice = DB::table('announcement_notice_sources')->where('announcement_id', $id)->first();
    expect($notice->push_preference_version)->not->toBeNull();
    Queue::assertPushed(SendAccountNoticePush::class, fn ($job): bool => $job->noticeId === $notice->notice_id && $job->delay === 5);
    expect(app(AnnouncementNoticeDelivery::class)->allowed($actor->fresh(), $notice->notice_id))->toBeTrue();
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    expect($delivery->calls)->toBe(1);
    $this->getJson('/api/v1/news/manage/'.$id.'/delivery')->assertOk()->assertJsonPath('accepted', 1)->assertJsonPath('pending', 0)->assertJsonPath('failed', 0);
    $foreground = app(ForegroundNoticeDelivery::class);
    expect($foreground->claimForeground($actor, $sessionId, $notice->notice_id))->toBeNull();
    $this->getJson('/api/v1/account/notifications/foreground')->assertOk()
        ->assertJsonPath('items.0.news_announcement_id', $id)->assertJsonPath('items.0.news_title', 'Push fixture');
    $next = $this->postJson('/api/v1/news/manage', [...$draft, 'title' => 'Foreground only fixture'])->assertCreated()->json('id');
    $review = $this->postJson('/api/v1/news/manage/'.$next.'/publish/review', ['revision' => 1, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$next.'/publish/commit', ['revision' => 1, 'policy_version' => 3, 'review_token' => $review])->assertOk();
    $nextNotice = DB::table('announcement_notice_sources')->where('announcement_id', $next)->value('notice_id');
    expect($foreground->claimForeground($actor, $sessionId, $nextNotice)['news_announcement_id'])->toBe($next)
        ->and($foreground->claimForeground($actor, $sessionId, $nextNotice))->toBeNull();
    app(PushSubscriptions::class)->deliverNotice($nextNotice, $delivery);
    expect($delivery->calls)->toBe(1);
    $this->assertDatabaseHas('account_notices', ['id' => $nextNotice, 'read_at' => null]);
    $this->assertDatabaseHas('announcement_recipients', ['announcement_id' => $next, 'user_id' => $actor->id, 'push_state' => 'skipped']);
    // An unrelated current browser can independently claim. Neither claim marks read.
    expect($foreground->claimForeground($actor, Str::random(40), $nextNotice))->not->toBeNull();
    $this->travel(16)->seconds();
    expect($foreground->claimForeground($actor, Str::random(40), $nextNotice))->toBeNull();
    $this->getJson('/api/v1/account/notifications/foreground')->assertOk()->assertExactJson(['items' => []]);

    $preferences = $this->getJson($pref)->assertOk()->json();
    // Treat all preexisting false values conservatively, including legacy rows
    // where the origin of the choice cannot be distinguished.
    DB::table('user_preferences')->where('user_id', $actor->id)->update(['chat_push_enabled' => false]);
    $this->patchJson($pref, ['account_id' => (string) $actor->id, 'version' => $preferences['version'], 'changes' => [['category' => 'announcements', 'channel' => 'browser_push', 'enabled' => false]]])->assertOk();
    $this->assertDatabaseHas('user_preferences', ['user_id' => $actor->id, 'chat_push_enabled' => false]);
    expect(app(AnnouncementNoticeDelivery::class)->allowed($actor->fresh(), $notice->notice_id))->toBeFalse();
    $review = $this->postJson('/api/v1/news/manage/'.$id.'/archive/review', ['revision' => 2, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/archive/commit', ['revision' => 2, 'policy_version' => 3, 'review_token' => $review])->assertOk();
    app(PushSubscriptions::class)->deliverNotice($notice->notice_id, $delivery);
    expect($delivery->calls)->toBe(1);
});

test('announcement form validation preserves middleware and service ordering for reader and draft routes', function () {
    $id = (string) Str::uuid7();
    $draft = ['policy_version' => 1, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'Draft fixture', 'body_markdown' => 'Safe fixture', 'expiry_days' => 30, 'pinned' => false];
    $this->getJson('/api/v1/news?limit=0')->assertUnauthorized();
    $this->postJson('/api/v1/news/manage', [])->assertUnauthorized();
    setForceMfaFixture(false);
    $actor = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    httpAnnouncementLogin($this, $actor);
    $this->getJson('/api/v1/news?limit=0')->assertUnprocessable()->assertJsonValidationErrors('limit');
    $this->getJson('/api/v1/news')->assertNotFound();
    $this->getJson('/api/v1/news/manage?page_size=51')->assertUnprocessable()->assertJsonValidationErrors('page_size');
    $this->getJson('/api/v1/news/manage/'.$id.'/readers?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
    $this->getJson('/api/v1/news/manage/options?selected=invalid')->assertStatus(422);
    $this->postJson('/api/v1/news/manage', [])->assertUnprocessable()->assertJsonValidationErrors(['policy_version', 'title', 'pinned']);
    $this->postJson('/api/v1/news/manage', [...$draft, 'expiry_days' => '30'])->assertUnprocessable()->assertJsonValidationErrors('expiry_days');
    $this->postJson('/api/v1/news/manage', $draft)->assertNotFound();
    $this->patchJson('/api/v1/news/manage/'.$id, $draft)->assertUnprocessable()->assertJsonValidationErrors('revision');
    $this->patchJson('/api/v1/news/manage/'.$id, [...$draft, 'revision' => 1])->assertNotFound();
    $this->patchJson('/api/v1/news/manage/not-a-uuid', [])->assertNotFound();
    expect(DB::table('announcements')->count())->toBe(0);
});
