<?php

use App\Models\User;
use App\Services\Announcements\AnnouncementScheduledTime;
use App\Services\Announcements\AnnouncementScheduling;
use App\Services\Auth\PortalSession;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

function schedulingLogin(object $test): User
{
    setForceMfaFixture(false);
    Queue::fake();
    $test->artisan('announcements:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.activate',
        'announcements.view', 'announcements.manage', 'announcements.publish']);
    $test->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $token = $test->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $test->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $token])->assertOk();

    return $actor;
}

function scheduleDraftPayload(array $overrides = []): array
{
    return array_replace(['policy_version' => 2, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'Scheduled fixture',
        'body_markdown' => 'Synthetic text', 'expiry_days' => 30, 'pinned' => false], $overrides);
}

test('a reviewed schedule publishes exactly once with expiry from actual publish and no early notices', function (): void {
    schedulingLogin($this);
    $id = $this->postJson('/api/v1/news/manage', scheduleDraftPayload())->assertCreated()->json('id');
    $path = '/api/v1/news/manage/'.$id;
    $this->getJson($path)->assertOk()->assertJsonPath('notify_recipients', true)->assertJsonPath('capabilities.canSchedule', true);
    $this->getJson('/api/v1/news/manage/options')->assertOk()->assertJsonPath('can_schedule', true);
    $when = now()->addMinutes(5)->setTimezone('Asia/Jakarta')->toIso8601String();
    $input = ['revision' => 1, 'policy_version' => 2, 'scheduled_at' => $when, 'timezone' => 'Asia/Jakarta'];
    $token = $this->postJson($path.'/schedule/review', $input)->assertOk()->assertJsonPath('notify_recipients', true)->json('token');
    $this->postJson($path.'/schedule/commit', [...$input, 'review_token' => $token])->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/schedule/commit', [...$input, 'review_token' => $token])
        ->assertOk()->assertJsonPath('status', 'scheduled')->assertJsonPath('revision', 2)->assertJsonPath('publish_generation', 0);
    $this->getJson($path)->assertOk()->assertJsonPath('status', 'scheduled')->assertJsonPath('scheduled_timezone', 'Asia/Jakarta');
    $this->getJson('/api/v1/news/manage?status=scheduled')->assertOk()->assertJsonPath('data.0.id', $id);
    $this->getJson('/api/v1/news/manage?status=draft')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    $this->patchJson($path, [...scheduleDraftPayload(['title' => 'Unreviewed change']), 'revision' => 2])->assertConflict();
    app(AnnouncementScheduling::class)->publishDue();
    expect(DB::table('announcement_notice_sources')->count())->toBe(0);
    $this->travel(6)->minutes();
    app(AnnouncementScheduling::class)->publishDue();
    app(AnnouncementScheduling::class)->publishDue();
    $this->getJson('/api/v1/news/'.$id)->assertOk()->assertJsonPath('publish_generation', 1);
    $this->getJson($path)->assertOk()->assertJsonPath('status', 'published')->assertJsonPath('scheduled_at', null);
    $row = DB::table('announcements')->where('id', $id)->first();
    expect(CarbonImmutable::parse($row->expires_at)->eq(CarbonImmutable::parse($row->published_at)->addDays(30)))->toBeTrue()
        ->and(DB::table('activity_log')->where('log_name', 'news')->where('target_ref', $id)->where('event', 'published')->count())->toBe(1)
        ->and(DB::table('announcement_notice_sources')->count())->toBe(1);
    $this->travelBack();
});

test('cancel then reschedule is revision-bound, keeps explicit OFF and blocks revoked publication authority', function (): void {
    $actor = schedulingLogin($this);
    $id = $this->postJson('/api/v1/news/manage', scheduleDraftPayload(['notify_recipients' => false]))->assertCreated()->json('id');
    $path = '/api/v1/news/manage/'.$id;
    $when = now()->addMinutes(5)->setTimezone('Asia/Jakarta')->toIso8601String();
    $input = ['revision' => 1, 'policy_version' => 2, 'scheduled_at' => $when, 'timezone' => 'Asia/Jakarta'];
    $token = $this->postJson($path.'/schedule/review', $input)->assertOk()->assertJsonPath('notify_recipients', false)->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/schedule/commit', [...$input, 'review_token' => $token])->assertOk();
    $cancel = ['revision' => 2, 'policy_version' => 2];
    $token = $this->postJson($path.'/cancel-schedule/review', $cancel)->assertOk()->assertJsonPath('scheduled_timezone', 'Asia/Jakarta')->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/cancel-schedule/commit', [...$cancel, 'review_token' => $token])->assertOk()->assertJsonPath('status', 'draft')->assertJsonPath('revision', 3);
    $input['revision'] = 3;
    $token = $this->postJson($path.'/schedule/review', $input)->assertOk()->assertJsonPath('notify_recipients', false)->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/schedule/commit', [...$input, 'review_token' => $token])->assertOk();
    $actor->revokePermissionTo('announcements.publish');
    $this->travel(6)->minutes();
    app(AnnouncementScheduling::class)->publishDue();
    expect(DB::table('announcements')->where('id', $id)->value('schedule_state'))->toBe('failed')
        ->and(DB::table('announcement_notice_sources')->count())->toBe(0);
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    $this->getJson($path)->assertOk()->assertJsonPath('status', 'schedule_failed')->assertJsonPath('capabilities.canSchedule', false);
    $this->travelBack();
});

test('scheduled time rejects wrong offset and DST gap, accepts explicit overlap offset', function (): void {
    $this->travelTo(CarbonImmutable::parse('2027-01-01T00:00:00Z'));
    expect(fn () => AnnouncementScheduledTime::parse('2027-03-14T02:30:00-05:00', 'America/New_York'))->toThrow(ValidationException::class)
        ->and(fn () => AnnouncementScheduledTime::parse('2027-05-01T10:00:00+00:00', 'Asia/Jakarta'))->toThrow(ValidationException::class)
        ->and(AnnouncementScheduledTime::parse('2027-11-07T01:30:00-04:00', 'America/New_York')->toIso8601String())->toBe('2027-11-07T05:30:00+00:00')
        ->and(AnnouncementScheduledTime::parse('2027-11-07T01:30:00-05:00', 'America/New_York')->toIso8601String())->toBe('2027-11-07T06:30:00+00:00');
    $this->travelBack();
});
