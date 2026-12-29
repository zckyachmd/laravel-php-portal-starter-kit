<?php

use App\Auth\PortalSession;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Jobs\BuildOperationsExport;
use App\Jobs\OperationsQueueHeartbeat;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Operations\OperationsExports;
use App\Services\Telemetry\OperationsHealth;
use App\Services\Telemetry\OperationsTelemetry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
    config(['operations.analytics_enabled' => false, 'operations.exports_enabled' => true]);
});

function operationsActor(array $permissions = [], bool $console = true): User
{
    $user = User::factory()->create();
    $user->givePermissionTo([...($console ? [PortalSession::ENTRY_PERMISSION] : []), ...$permissions]);

    return $user;
}

function operationsSession(User $user): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)];
}

function operationsRoleEvent(User $actor, string $name = 'Synthetic reviewer', mixed $time = null): string
{
    $role = Role::create(['name' => $name, 'guard_name' => 'web']);
    $id = (string) Str::uuid7();
    DB::table('app_role_events')->insert([
        'id' => $id, 'actor_user_id' => $actor->id, 'role_id' => $role->id, 'event' => 'role_updated',
        'previous' => json_encode(['name' => 'Before', 'description' => 'NEVER_EXPOSE_OLD', 'permissions' => ['modules.manage', 'synthetic.unknown.previous']]),
        'current' => json_encode(['name' => 'After', 'description' => 'NEVER_EXPOSE_NEW', 'permissions' => ['users.view', 'synthetic.unknown.current'], 'secret' => 'DO_NOT_RETURN_RAW']),
        'version' => 2, 'created_at' => $time ?? now(),
    ]);

    return 'role:'.$id;
}

function operationsTeamMember(User $actor, Team $team, array $permissions): void
{
    $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => $actor->id, 'active' => true, 'team_admin' => false]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Operations viewer', 'active' => true]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $member->id, 'team_role_id' => $role->id, 'created_at' => now(), 'updated_at' => now()]);
    foreach ($permissions as $permission) {
        DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => $permission]);
    }
}

it('keeps Activity and Audit independently authorized and returns only allowlisted durable event summaries within retention', function (): void {
    $activity = operationsActor(['activity.view']);
    $audit = operationsActor(['audit.view']);
    $unprivileged = operationsActor();
    $operator = User::factory()->create(['name' => 'Synthetic actor']);
    $recent = operationsRoleEvent($operator);
    $old = operationsRoleEvent($operator, 'Older role', now()->subDays(100));
    DB::table('account_security_event_audit')->insert(['id' => (string) Str::uuid7(), 'actor_user_id' => $operator->id, 'event' => 'recovery_codes_viewed', 'created_at' => now()]);
    DB::table('user_admin_events')->insert(['id' => (string) Str::uuid7(), 'actor_user_id' => $operator->id, 'target_user_id' => $activity->id, 'event' => 'account_deactivated', 'reason' => 'SECRET_REASON_DO_NOT_EXPOSE', 'created_at' => now()]);
    $base = '/api/v1/operations';
    $this->getJson($base.'/logs/activity')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix');
    $this->actingAs($unprivileged, 'web')->withSession(operationsSession($unprivileged))->getJson($base.'/logs/scopes')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix')->assertJsonPath('can_activity', false)->assertJsonPath('scopes', []);
    $this->getJson($base.'/logs/activity')->assertForbidden();
    $this->actingAs($activity, 'web')->withSession(operationsSession($activity));
    $this->getJson($base.'/logs/scopes')->assertOk()->assertJsonPath('can_activity', true)->assertJsonPath('can_audit', false)->assertJsonPath('can_analytics', false)->assertJsonPath('can_activity_export', false);
    $this->getJson($base.'/logs/audit')->assertForbidden();
    $this->getJson($base.'/analytics')->assertForbidden();
    $this->postJson($base.'/logs/activity/export', ['filters' => []])->assertForbidden();
    $this->getJson('/api/v1/navigation')->assertOk()->assertJsonFragment(['route_key' => 'logs'])->assertJsonMissing(['route_key' => 'analytics']);
    $body = $this->getJson($base.'/logs/activity?module=roles&search=Synthetic&per_page=20')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $recent)->assertJsonPath('data.0.outcome', 'succeeded')->json();
    expect(json_encode($body))->not->toContain('DO_NOT_RETURN_RAW', 'NEVER_EXPOSE', 'synthetic.unknown');
    $this->getJson($base.'/logs/activity/event/'.$recent)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix')->assertJsonPath('changes', [])->assertJsonPath('references', null);
    $this->getJson($base.'/logs/activity/event/'.$old)->assertNotFound();
    $this->getJson($base.'/logs/activity?module=account')->assertOk()->assertJsonCount(0, 'data');
    $this->actingAs($audit, 'web')->withSession(operationsSession($audit));
    $this->getJson($base.'/logs/activity')->assertForbidden();
    $this->getJson($base.'/logs/audit?module=roles&action=role.role_updated')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.outcome', null);
    $details = $this->getJson($base.'/logs/audit/event/'.$recent)->assertOk()->assertJsonPath('references.event_id', $recent)->assertJsonPath('references.version', 2)->assertJsonPath('details_available', true)->json();
    expect(array_column($details['changes'], 'field'))->toContain('Permissions added', 'Permissions removed', 'Description changed');
    expect(json_encode($details))->not->toContain('DO_NOT_RETURN_RAW', 'NEVER_EXPOSE', 'synthetic.unknown', 'SECRET_REASON');
    $this->getJson($base.'/logs/audit/event/'.$old)->assertOk();
    $this->getJson($base.'/logs/audit?module=account')->assertOk()->assertJsonCount(1, 'data');
    $this->getJson($base.'/logs/audit?module=users')->assertOk()->assertJsonMissing(['reason' => 'SECRET_REASON_DO_NOT_EXPOSE']);
    $this->getJson($base.'/logs/audit?sort=unexpected')->assertUnprocessable();
});

it('keeps exact Team workspace Operations independent from global application grants and excludes duplicate admission membership history', function (): void {
    if (ProductProfile::TEAMS_MODE !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspaces not installed.');
    }
    $member = operationsActor([], console: false);
    $global = operationsActor(['activity.view', 'audit.view']);
    $reviewer = operationsActor(['activity.view', 'audit.view', 'teams.view']);
    $actor = User::factory()->create();
    $team = Team::create(['name' => 'Synthetic Team', 'active' => true]);
    $other = Team::create(['name' => 'Synthetic Other', 'active' => true]);
    operationsTeamMember($member, $team, ['team.activity.view']);
    $event = (string) Str::uuid7();
    DB::table('team_events')->insert([
        ['id' => $event, 'team_id' => $team->id, 'actor_user_id' => $actor->id, 'version' => 1, 'action' => 'team.updated', 'target_id' => $team->id, 'details' => '{}', 'created_at' => now()],
        ['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'actor_user_id' => $actor->id, 'version' => 2, 'action' => 'invitation_accepted', 'target_id' => null, 'details' => '{}', 'created_at' => now()],
        ['id' => (string) Str::uuid7(), 'team_id' => $other->id, 'actor_user_id' => $actor->id, 'version' => 1, 'action' => 'team.updated', 'target_id' => $other->id, 'details' => '{}', 'created_at' => now()],
    ]);
    $base = '/api/v1/workspace/'.$team->id.'/operations';
    $this->actingAs($member, 'web')->withSession(operationsSession($member));
    $this->getJson($base.'/logs/scopes')->assertOk()->assertJsonPath('can_activity', true)->assertJsonPath('can_audit', false)->assertJsonCount(1, 'scopes');
    $this->getJson($base.'/logs/activity')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.scope.id', (string) $team->id)->assertJsonPath('data.0.id', 'team:'.$event);
    $this->getJson($base.'/logs/activity?scope=app')->assertNotFound();
    $this->getJson($base.'/logs/audit')->assertForbidden();
    $this->getJson('/api/v1/workspace/'.$other->id.'/operations/logs/activity')->assertNotFound();
    $this->getJson('/api/v1/operations/logs/activity')->assertForbidden();
    $this->actingAs($global, 'web')->withSession(operationsSession($global))->getJson('/api/v1/operations/logs/activity?module=teams')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/operations/logs/activity?scope='.$team->id)->assertNotFound();
    $this->actingAs($reviewer, 'web')->withSession(operationsSession($reviewer))->getJson('/api/v1/operations/logs/audit?scope='.$other->id)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.scope.id', (string) $other->id);
});

it('generates a private limited encrypted export, reauthorizes retrieval and prunes expired artifacts', function (): void {
    Queue::fake();
    $actor = operationsActor(['activity.view', 'activity.export']);
    $other = operationsActor(['activity.view', 'activity.export']);
    operationsRoleEvent($actor, '=SyntheticFormula');
    $base = '/api/v1/operations/logs/activity/export';
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $receipt = $this->postJson($base, ['filters' => ['module' => 'roles', 'search' => 'SyntheticFormula'], 'columns' => ['time', 'target', 'action']])->assertStatus(202)->assertJsonPath('state', 'queued')->json();
    Queue::assertPushed(BuildOperationsExport::class, fn ($job) => $job->id === $receipt['id']);
    $job = Queue::pushed(BuildOperationsExport::class)->first();
    $job->handle(app(OperationsExports::class));
    $this->getJson($base.'/'.$receipt['id'])->assertOk()->assertJsonPath('state', 'ready');
    $row = DB::table('portal_operations_exports')->where('id', $receipt['id'])->first();
    expect($row->encrypted_csv)->not->toContain('SyntheticFormula');
    expect($row->encrypted_filters)->not->toContain('SyntheticFormula');
    $response = $this->get($base.'/'.$receipt['id'].'/download')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix');
    expect($response->getContent())->toContain("'=SyntheticFormula", 'Role updated')->not->toContain('DO_NOT_RETURN_RAW');
    $this->actingAs($other, 'web')->withSession(operationsSession($other))->getJson($base.'/'.$receipt['id'])->assertNotFound();
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $actor->revokePermissionTo('activity.export');
    $this->getJson($base.'/'.$receipt['id'])->assertForbidden();
    $actor->givePermissionTo('activity.export');
    $this->travel(25)->hours();
    $this->getJson($base.'/'.$receipt['id'])->assertNotFound();
    app(OperationsExports::class)->pruneExpired();
    $this->assertDatabaseMissing('portal_operations_exports', ['id' => $receipt['id']]);
    $this->assertDatabaseHas('portal_operations_export_events', ['export_id' => $receipt['id'], 'action' => 'downloaded']);
});

it('collects only opt-in aggregate allowlisted templates, suppresses small cohorts and returns actual measured percent/error histograms', function (): void {
    $actor = operationsActor(['analytics.view', 'users.view']);
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $base = '/api/v1/operations/analytics?scope=app&module=users';
    $this->getJson($base)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix')->assertJsonPath('collection_status', 'disabled')->assertJsonPath('summary.actions', null)->assertJsonPath('summary.p95_ms', null)->assertJsonPath('summary.error_rate', null);
    $this->getJson('/api/v1/users')->assertOk();
    $this->assertDatabaseCount('portal_analytics_buckets', 0);
    setRuntimeFixture('operations', ['analytics_enabled' => true]);
    $this->getJson($base)->assertOk()->assertJsonPath('collection_status', 'no_samples')->assertJsonPath('summary.actions', null);
    $this->getJson('/api/v1/users')->assertOk();
    $this->getJson($base)->assertOk()->assertJsonPath('collection_status', 'collecting')->assertJsonPath('summary.actions', 1)->assertJsonPath('summary.active_accounts', null);
    foreach (range(1, 4) as $_) {
        $participant = operationsActor(['users.view']);
        $this->actingAs($participant, 'web')->withSession(operationsSession($participant))->getJson('/api/v1/users')->assertOk();
    }
    $telemetry = app(OperationsTelemetry::class);
    $telemetry->collect('GET api/v1/users', 'app', $actor, 503, 180);
    $telemetry->collect('GET api/v1/NOT_A_REAL_TEMPLATE/secret', 'app', $actor, 200, 25);
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $body = $this->getJson($base)->assertOk()->assertJsonPath('collection_status', 'collecting')->assertJsonPath('summary.actions', 5)->assertJsonPath('summary.eligible_requests', 6)->assertJsonPath('summary.active_accounts', 5)->assertJsonPath('summary.error_rate', 16.67)->json();
    expect($body['summary']['p95_ms'])->toBeGreaterThanOrEqual(200);
    expect(json_encode($body))->not->toContain('cohort_key', 'actor_user_id', 'NOT_A_REAL_TEMPLATE');
    expect(DB::table('portal_analytics_adoption')->where('module', 'users')->count())->toBe(5);
    $this->assertDatabaseMissing('portal_analytics_buckets', ['operation' => 'NOT_A_REAL_TEMPLATE']);
    expect(array_keys((array) DB::table('portal_analytics_adoption')->first()))->toBe(['bucket_start', 'scope_key', 'module', 'cohort_key']);
    foreach ($body['health'] as $health) {
        if ($health['service'] !== 'API') {
            expect($health['status'])->not->toBe('healthy');
        }
    }
    $this->travel(91)->days();
    $telemetry->pruneExpired();
    $this->assertDatabaseCount('portal_analytics_adoption', 0);
    $this->assertDatabaseCount('portal_analytics_buckets', 0);
});

it('probes only opt-in local transport reachability and an actual queue heartbeat, expires stale samples and never stacks heartbeat jobs', function (): void {
    Queue::fake();
    $health = app(OperationsHealth::class);
    config(['queue.default' => 'database', 'mail.default' => 'array', 'broadcasting.default' => 'null']);
    $health->probe();
    Queue::assertNothingPushed();
    $this->assertDatabaseCount('portal_operations_health', 0);
    setRuntimeFixture('operations', ['analytics_enabled' => true]);
    $socket = stream_socket_server('tcp://127.0.0.1:0');
    expect(is_resource($socket))->toBeTrue();
    $port = (int) substr((string) stream_socket_get_name($socket, false), strrpos((string) stream_socket_get_name($socket, false), ':') + 1);
    config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => '127.0.0.1', 'mail.mailers.smtp.port' => $port, 'mail.mailers.smtp.url' => null]);
    try {
        $health->probe();
        $health->probe();
        Queue::assertPushed(OperationsQueueHeartbeat::class, 1);
        $report = array_column($health->report(), null, 'service');
        expect($report['Queue']['status'])->toBe('unavailable');
        expect($report['Mail']['status'])->toBe('available');
        expect($report['WebSocket']['status'])->toBe('not_configured');
        $job = Queue::pushed(OperationsQueueHeartbeat::class)->first();
        $job->handle($health);
        expect(array_column($health->report(), null, 'service')['Queue']['status'])->toBe('healthy');
        $this->travel(6)->minutes();
        $report = array_column($health->report(), null, 'service');
        expect($report['Queue']['status'])->toBe('unavailable');
        expect($report['Mail']['status'])->toBe('unavailable');
        setRuntimeFixture('operations', ['analytics_enabled' => false]);
        $health->probe();
        Queue::assertPushed(OperationsQueueHeartbeat::class, 1);
        expect(array_column($health->report(), null, 'service')['Mail']['checked_at'])->toBeNull();
    } finally {
        fclose($socket);
    }
});
