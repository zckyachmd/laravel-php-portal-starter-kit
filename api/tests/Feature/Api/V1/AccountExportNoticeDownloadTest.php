<?php

use App\Auth\PortalSession;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Operations\OperationsExports;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
    setRuntimeFixture('operations', ['exports_enabled' => true]);
    config(['webpush.enabled' => false]);
    Queue::fake();
});

function exportNoticeAccount(bool $global = true): User
{
    $user = User::factory()->create();
    if ($global) {
        $user->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'activity.view', 'activity.export']);
    }

    return $user->refresh();
}

function exportNoticeProof(User $user): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)];
}

it('downloads the same private ready file through the owned notice and preserves ordinary notice shape', function (string $format): void {
    $actor = exportNoticeAccount();
    $other = exportNoticeAccount();
    $base = '/api/v1/account/notifications';
    $export = '/api/v1/operations/logs/activity/export';
    $this->actingAs($actor, 'web')->withSession(exportNoticeProof($actor));
    $body = ['filters' => ['scope' => 'app'], 'columns' => ['time'], 'format' => $format];
    $receipt = $this->postJson($export, $body)->assertAccepted()->assertJsonPath('format', $format)->json();
    $job = $receipt['id'];
    $this->postJson($export, $body)->assertConflict();
    $this->postJson($export, [...$body, 'format' => $format === 'csv' ? 'xlsx' : 'csv'])->assertConflict();
    $this->getJson($base)->assertOk()->assertJsonCount(0, 'items');
    $service = app(OperationsExports::class);
    $service->generate($job);
    $service->generate($job);
    $notice = DB::table('account_notice_export_sources')->where('export_id', $job)->value('notice_id');
    $this->assertDatabaseCount('account_notice_export_sources', 1);
    $list = $this->getJson($base)->assertOk()->assertJsonCount(1, 'items')->assertJsonPath('items.0.download_available', true)->json('items.0');
    expect(array_keys($list))->toBe(['id', 'type', 'created_at', 'read_at', 'download_available', 'download_expires_at']);
    expect($list['id'])->toBe($notice);
    expect(Carbon::parse($list['download_expires_at'])->eq(Carbon::parse($receipt['expires_at'])))->toBeTrue();
    $path = $base.'/'.$notice.'/download';
    $directResponse = $this->get($export.'/'.$job.'/download')->assertOk();
    $direct = $directResponse->getContent();
    $download = $this->get($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('Content-Disposition', $directResponse->headers->get('Content-Disposition'))->assertHeader('X-Content-Type-Options', 'nosniff')->getContent();
    expect($download)->toBe($direct);
    expect($directResponse->headers->get('Content-Disposition'))->toMatch('/^attachment; filename="logs-activity-\d{8}-\d{6}[+-]\d{4}\.'.$format.'"$/');
    $this->assertDatabaseHas('portal_operations_exports', ['id' => $job, 'format' => $format]);
    if ($format === 'xlsx') {
        expect($download)->toStartWith("PK\x03\x04");
        $this->assertDatabaseHas('portal_operations_exports', ['id' => $job, 'encrypted_csv' => null]);
    }
    $this->assertDatabaseHas('portal_operations_export_events', ['export_id' => $job, 'actor_user_id' => $actor->id, 'action' => 'downloaded', 'format' => $format]);
    expect(DB::table('portal_operations_export_events')->where('export_id', $job)->where('action', 'downloaded')->count())->toBe(2);
    $this->postJson($base.'/'.$notice.'/read')->assertNoContent();
    $this->getJson($base)->assertOk()->assertJsonPath('items.0.download_available', true);
    $this->getJson($base.'/'.$job.'/download')->assertNotFound();
    $security = (string) Str::uuid7();
    DB::table('account_notices')->insert(['id' => $security, 'user_id' => $actor->id, 'type' => 'account.password_changed', 'created_at' => now()]);
    $this->getJson($base.'/'.$security.'/download')->assertNotFound();
    $securityItem = collect($this->getJson($base)->assertOk()->json('items'))->firstWhere('id', $security);
    expect(array_keys($securityItem))->toBe(['id', 'type', 'created_at', 'read_at']);
    $this->actingAs($other, 'web')->withSession(exportNoticeProof($other));
    $this->getJson($path)->assertNotFound();
    $this->getJson($base)->assertOk()->assertJsonCount(0, 'items');
    $this->actingAs($actor, 'web')->withSession(exportNoticeProof($actor));
    $actor->revokePermissionTo('activity.export');
    $actor->refresh();
    expect(collect($this->getJson($base)->assertOk()->json('items'))->firstWhere('id', $notice)['download_available'])->toBeFalse();
    $this->getJson($path)->assertForbidden();
    $actor->givePermissionTo('activity.export');
    $actor->refresh();
    setRuntimeFixture('operations', ['exports_enabled' => false]);
    expect(collect($this->getJson($base)->assertOk()->json('items'))->firstWhere('id', $notice)['download_available'])->toBeFalse();
    $this->getJson($path)->assertForbidden();
    setRuntimeFixture('operations', ['exports_enabled' => true]);
    $expiry = now()->subMinute()->startOfSecond();
    DB::table('portal_operations_exports')->where('id', $job)->update(['expires_at' => $expiry]);
    $expired = collect($this->getJson($base)->assertOk()->json('items'))->firstWhere('id', $notice);
    expect($expired['download_available'])->toBeFalse();
    expect(Carbon::parse($expired['download_expires_at'])->eq($expiry))->toBeTrue();
    $this->getJson($path)->assertNotFound();
    $this->getJson($export.'/'.$job.'/download')->assertNotFound();
    $service->pruneExpired();
    expect(collect($this->getJson($base)->assertOk()->json('items'))->firstWhere('id', $notice)['download_available'])->toBeFalse();
    $this->getJson($path)->assertNotFound();
    $this->assertDatabaseMissing('account_notice_export_sources', ['notice_id' => $notice]);
    $this->assertDatabaseMissing('portal_operations_exports', ['id' => $job]);
    expect(collect($this->getJson($base)->assertOk()->json('items'))->firstWhere('id', $notice))->not->toHaveKey('download_expires_at');
    $this->assertDatabaseHas('portal_operations_export_events', ['export_id' => $job, 'action' => 'downloaded']);
    $this->assertDatabaseHas('account_notices', ['id' => $notice, 'user_id' => $actor->id]);
})->with(['csv', 'xlsx']);

it('requires the current exact team membership and export permission for a workspace notice', function (): void {
    if (ProductProfile::TEAMS_MODE !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspace is not installed.');
    }
    $actor = exportNoticeAccount(false);
    $team = Team::create(['name' => 'Synthetic export team', 'description' => '']);
    $membership = TeamMembership::create(['team_id' => $team->id, 'user_id' => $actor->id, 'active' => true, 'team_admin' => false]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Synthetic exporter', 'active' => true]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $membership->id, 'team_role_id' => $role->id]);
    DB::table('team_role_permissions')->insert([['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.activity.view'], ['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.activity.export']]);
    $this->actingAs($actor, 'web')->withSession(exportNoticeProof($actor));
    $job = app(OperationsExports::class)->enqueue($actor, 'activity', $team->id, ['scope' => $team->id], ['time']);
    app(OperationsExports::class)->generate($job['id']);
    $notice = DB::table('account_notice_export_sources')->where('export_id', $job['id'])->value('notice_id');
    $base = '/api/v1/account/notifications';
    $this->getJson($base)->assertOk()->assertJsonPath('items.0.download_available', true);
    $this->get($base.'/'.$notice.'/download')->assertOk();
    DB::table('team_role_permissions')->where('team_role_id', $role->id)->where('permission_key', 'team.activity.export')->delete();
    $this->getJson($base)->assertOk()->assertJsonPath('items.0.download_available', false);
    $this->getJson($base.'/'.$notice.'/download')->assertForbidden();
});

it('retains pre-format CSV downloads without changing the stored bytes', function (): void {
    $actor = exportNoticeAccount();
    $export = '/api/v1/operations/logs/activity/export';
    $this->actingAs($actor, 'web')->withSession(exportNoticeProof($actor));
    $id = $this->postJson($export, ['filters' => ['scope' => 'app'], 'columns' => ['time']])->assertAccepted()->json('id');
    app(OperationsExports::class)->generate($id);
    DB::table('portal_operations_exports')->where('id', $id)->update(['filename' => null]);
    $notice = DB::table('account_notice_export_sources')->where('export_id', $id)->value('notice_id');
    $direct = $this->get($export.'/'.$id.'/download')->assertOk()->assertHeader('Content-Disposition', 'attachment; filename="activity.csv"')->getContent();
    $inbox = $this->get('/api/v1/account/notifications/'.$notice.'/download')->assertOk()->assertHeader('Content-Disposition', 'attachment; filename="operations-export.csv"')->getContent();
    expect($inbox)->toBe($direct);
});
