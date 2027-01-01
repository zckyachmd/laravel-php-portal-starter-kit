<?php

use App\Enums\Installation\TeamsMode;
use App\Jobs\SendAnnouncementEmail;
use App\Models\User;
use App\Services\Announcements\AnnouncementEmailDelivery;
use App\Services\Announcements\AnnouncementScheduling;
use App\Services\Auth\PortalSession;
use App\Support\Installation\ProductProfile;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\CommittedMailDatabase;

uses(CommittedMailDatabase::class);

function announcementEmailLogin(object $test, User $user): void
{
    $test->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user), 'auth.password_confirmed_at' => now()->timestamp]);
}

function announcementEmailSetup(object $test): array
{
    setForceMfaFixture(false);
    config(['app.url' => 'https://portal.example.test', 'mail.default' => 'array', 'mail.from.address' => 'portal@example.test']);
    Queue::fake();
    $test->artisan('announcements:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $admin = User::factory()->create(['email' => 'publisher@example.test']);
    $admin->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.manage', 'settings.announcements.activate', 'announcements.view', 'announcements.manage', 'announcements.publish']);
    announcementEmailLogin($test, $admin);
    $activation = $test->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $test->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $activation])->assertOk();
    $test->getJson('/api/v1/settings/modules/news')->assertOk()->assertJsonPath('email_enabled', false);
    $settings = ['version' => 2, 'default_expiry_days' => 30, 'archive_retention_days' => 180, 'email_enabled' => true];
    $token = $test->postJson('/api/v1/settings/modules/news/review', $settings)->assertOk()->json('token');
    $test->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/settings/modules/news/commit', [...$settings, 'review_token' => $token])->assertOk()->assertJsonPath('email_enabled', true);
    $recipient = User::factory()->create(['email' => 'recipient@example.test']);
    $recipient->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'announcements.view']);

    return [$admin, $recipient];
}

function announcementEmailOpt(object $test, User $recipient, bool $enabled, int $version = 1): void
{
    announcementEmailLogin($test, $recipient);
    $test->patchJson('/api/v1/account/notification-preferences', ['account_id' => (string) $recipient->id, 'version' => $version, 'changes' => [['category' => 'announcements', 'channel' => 'email', 'enabled' => $enabled]]])->assertOk();
}

function announcementEmailDraft(object $test, User $admin, bool $email): string
{
    announcementEmailLogin($test, $admin);

    return $test->postJson('/api/v1/news/manage', ['policy_version' => 3, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'PRIVATE fixture title', 'body_markdown' => 'PRIVATE fixture body', 'expiry_days' => 30, 'pinned' => false, 'notify_recipients' => true, 'notify_email' => $email])->assertCreated()->json('id');
}

function announcementEmailPublish(object $test, string $id, int $estimate): void
{
    $input = ['revision' => 1, 'policy_version' => 3];
    $token = $test->postJson('/api/v1/news/manage/'.$id.'/publish/review', $input)->assertOk()->assertJsonPath('emailAccounts', $estimate)->json('token');
    $test->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/publish/commit', [...$input, 'review_token' => $token])->assertOk();
}

it('requires independent publisher and recipient consent, then sends one generic tracked email', function (): void {
    [$admin, $recipient] = announcementEmailSetup($this);
    announcementEmailPublish($this, announcementEmailDraft($this, $admin, false), 0);
    announcementEmailPublish($this, announcementEmailDraft($this, $admin, true), 0);
    $this->assertDatabaseCount('announcement_email_sources', 0);
    announcementEmailOpt($this, $recipient, true);
    $id = announcementEmailDraft($this, $admin, true);
    announcementEmailPublish($this, $id, 1);
    $row = DB::table('announcement_email_sources')->sole();
    Queue::assertPushed(SendAnnouncementEmail::class, 1);
    $transport = Mail::mailer('array')->getSymfonyTransport();
    expect($transport)->toBeInstanceOf(ArrayTransport::class);
    app(AnnouncementEmailDelivery::class)->deliver($row->delivery_id);
    app(AnnouncementEmailDelivery::class)->deliver($row->delivery_id);
    $ledger = DB::table('mail_deliveries')->where('id', $row->delivery_id)->sole();
    expect($ledger->state)->toBe('accepted')->and((int) $ledger->attempt_count)->toBe(1)
        ->and($ledger->source)->toBe('announcement')
        ->and($ledger->requested_at)->toBe(DB::table('announcements')->where('id', $id)->value('published_at'))
        ->and(Crypt::decryptString($ledger->preview_html))->not->toContain('PRIVATE fixture', 'recipient@example.test');
    expect($transport->messages())->toHaveCount(1);
});

it('rechecks revoked consent before sending and never replays skipped mail', function (): void {
    [$admin, $recipient] = announcementEmailSetup($this);
    announcementEmailOpt($this, $recipient, true);
    $id = announcementEmailDraft($this, $admin, true);
    announcementEmailPublish($this, $id, 1);
    $row = DB::table('announcement_email_sources')->sole();
    announcementEmailOpt($this, $recipient, false, 2);
    app(AnnouncementEmailDelivery::class)->deliver($row->delivery_id);
    announcementEmailOpt($this, $recipient, true, 3);
    app(AnnouncementEmailDelivery::class)->deliver($row->delivery_id);
    expect(DB::table('mail_deliveries')->where('id', $row->delivery_id)->value('state'))->toBe('skipped');
});

it('creates no email intents until the approved scheduled publication becomes due', function (): void {
    [$admin, $recipient] = announcementEmailSetup($this);
    announcementEmailOpt($this, $recipient, true);
    $id = announcementEmailDraft($this, $admin, true);
    $input = ['revision' => 1, 'policy_version' => 3, 'scheduled_at' => now()->addMinutes(5)->setTimezone('Asia/Jakarta')->toIso8601String(), 'timezone' => 'Asia/Jakarta'];
    $token = $this->postJson('/api/v1/news/manage/'.$id.'/schedule/review', $input)->assertOk()->assertJsonPath('estimated_email_accounts', 1)->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/schedule/commit', [...$input, 'review_token' => $token])->assertOk();
    app(AnnouncementScheduling::class)->publishDue();
    $this->assertDatabaseCount('announcement_email_sources', 0);
    $this->travel(6)->minutes();
    app(AnnouncementScheduling::class)->publishDue();
    app(AnnouncementScheduling::class)->publishDue();
    $this->assertDatabaseCount('announcement_email_sources', 1);
    Queue::assertPushed(SendAnnouncementEmail::class, 1);
    $this->travelBack();
});

it('does not expose or send optional email when SMTP is unavailable', function (): void {
    [$admin, $recipient] = announcementEmailSetup($this);
    config(['mail.default' => 'log']);
    announcementEmailLogin($this, $recipient);
    $this->patchJson('/api/v1/account/notification-preferences', ['account_id' => (string) $recipient->id, 'version' => 1, 'changes' => [['category' => 'announcements', 'channel' => 'email', 'enabled' => true]]])->assertUnprocessable();
    announcementEmailLogin($this, $admin);
    $this->getJson('/api/v1/news/manage/options')->assertOk()->assertJsonPath('can_email', false);
    $this->postJson('/api/v1/news/manage', ['policy_version' => 3, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'Synthetic title', 'body_markdown' => 'Synthetic body', 'expiry_days' => 30, 'pinned' => false, 'notify_recipients' => true, 'notify_email' => true])->assertUnprocessable();
    Queue::assertNotPushed(SendAnnouncementEmail::class);
    $this->assertDatabaseCount('announcement_email_sources', 0);
});

function announcementEmailTeam(User $actor, array $keys, ?string $team = null, bool $admin = false): string
{
    $id = fn () => (string) Str::uuid7();
    if ($team === null) {
        $team = $id();
        DB::table('teams')->insert(['id' => $team, 'name' => 'Synthetic email team', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }
    $membership = $id();
    $role = $id();
    DB::table('team_memberships')->insert(['id' => $membership, 'team_id' => $team, 'user_id' => $actor->id, 'active' => true, 'team_admin' => $admin, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_roles')->insert(['id' => $role, 'team_id' => $team, 'name' => 'Synthetic email role '.$actor->id, 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_role_assignments')->insert(['id' => $id(), 'team_id' => $team, 'membership_id' => $membership, 'team_role_id' => $role, 'created_at' => now(), 'updated_at' => now()]);
    foreach ($keys as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team, 'team_role_id' => $role, 'permission_key' => $key]);
    }

    return $team;
}

it('queues only eligible opted-in team readers and skips a removed member before transport', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Workspace routes are unavailable in SingleWorkspace mode.');
    }
    [$admin, $recipient] = announcementEmailSetup($this);
    $team = announcementEmailTeam($recipient, ['team.announcements.view']);
    $second = User::factory()->create(['email' => 'other-recipient@example.test']);
    announcementEmailTeam($second, ['team.announcements.view'], $team);
    $foreign = User::factory()->create(['email' => 'foreign@example.test']);
    announcementEmailTeam($foreign, ['team.announcements.view']);
    $publisher = User::factory()->create(['email' => 'team-publisher@example.test']);
    announcementEmailTeam($publisher, ['team.announcements.view', 'team.announcements.manage', 'team.announcements.publish'], $team, true);
    announcementEmailOpt($this, $recipient, true);
    announcementEmailOpt($this, $second, true);
    announcementEmailOpt($this, $foreign, true);
    announcementEmailLogin($this, $publisher);
    $path = '/api/v1/workspace/'.$team.'/news/manage';
    $id = $this->postJson($path, ['policy_version' => 3, 'scope_kind' => 'teams', 'team_ids' => [$team], 'title' => 'PRIVATE team title', 'body_markdown' => 'PRIVATE team body', 'expiry_days' => 30, 'pinned' => false, 'notify_recipients' => true, 'notify_email' => true])->assertCreated()->json('id');
    $input = ['revision' => 1, 'policy_version' => 3];
    $token = $this->postJson($path.'/'.$id.'/publish/review', $input)->assertOk()->assertJsonPath('emailAccounts', 2)->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/'.$id.'/publish/commit', [...$input, 'review_token' => $token])->assertOk();
    $rows = DB::table('announcement_email_sources')->where('announcement_id', $id)->get()->keyBy('user_id');
    expect($rows->count())->toBe(2)->and($rows->has($foreign->id))->toBeFalse();
    DB::table('team_memberships')->where('team_id', $team)->where('user_id', $recipient->id)->update(['active' => false]);
    app(AnnouncementEmailDelivery::class)->deliver($rows[$recipient->id]->delivery_id);
    app(AnnouncementEmailDelivery::class)->deliver($rows[$second->id]->delivery_id);
    expect(DB::table('mail_deliveries')->where('id', $rows[$recipient->id]->delivery_id)->value('state'))->toBe('skipped');
    expect(DB::table('mail_deliveries')->where('id', $rows[$second->id]->delivery_id)->value('state'))->toBe('accepted');
});
