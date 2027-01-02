<?php

use App\Enums\Installation\TeamsMode;
use App\Jobs\BuildOperationsExport;
use App\Jobs\OperationsQueueHeartbeat;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Operations\OperationEvents;
use App\Services\Operations\OperationsExports;
use App\Services\Telemetry\OperationsHealth;
use App\Services\Telemetry\OperationsTelemetry;
use App\Support\Installation\ProductProfile;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
    setRuntimeFixture('operations', ['analytics_enabled' => false]);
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

function operationsFixture(string $source, string $event, User $actor, string $module, string $targetType, ?string $target = null, ?string $team = null, ?int $revision = null, ?string $domain = null, array $changes = [], mixed $time = null, ?string $id = null): string
{
    $definition = OperationEvents::EVENTS[$source][$event] ?? ['Unregistered fixture', 'succeeded', true, true];
    $id ??= (string) Str::uuid7();
    $time ??= now();
    DB::table('activity_log')->insert([
        'id' => $id, 'log_name' => $source, 'event' => $event, 'description' => $definition[0],
        'module' => $module, 'target_type' => $targetType, 'target_ref' => $target, 'scope_team_id' => $team,
        'actor_kind' => 'account', 'causer_id' => $actor->id, 'causer_type' => User::class,
        'revision' => $revision, 'revision_domain' => $domain, 'outcome' => $definition[1],
        'activity_visible' => $definition[2], 'audit_visible' => $definition[3],
        'attribute_changes' => json_encode($changes, JSON_THROW_ON_ERROR), 'properties' => '{}',
        'created_at' => $time, 'updated_at' => $time,
    ]);

    return $id;
}

function operationsRoleEvent(User $actor, string $name = 'Synthetic reviewer', mixed $time = null, bool $changed = true): string
{
    $role = Role::create(['name' => $name, 'guard_name' => 'web']);

    return operationsFixture('role', 'role_updated', $actor, 'roles', 'role', (string) $role->id, revision: 2, changes: $changed ? [
        'role.name' => ['before' => null, 'after' => 'Changed'],
        'role.description' => ['before' => null, 'after' => 'Changed'],
        'permissions.added' => ['before' => null, 'after' => 'users.view'],
        'permissions.removed' => ['before' => 'modules.manage', 'after' => null],
    ] : [], time: $time);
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
    operationsFixture('account', 'recovery_codes_viewed', $operator, 'account', 'account');
    operationsFixture('user', 'account_deactivated', $operator, 'users', 'account', (string) $activity->id);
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
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspaces not installed.');
    }
    $member = operationsActor([], console: false);
    $global = operationsActor(['activity.view', 'audit.view']);
    $reviewer = operationsActor(['activity.view', 'audit.view', 'teams.view', 'teams.audit.view']);
    $actor = User::factory()->create();
    $team = Team::create(['name' => 'Synthetic Team', 'active' => true]);
    $other = Team::create(['name' => 'Synthetic Other', 'active' => true]);
    operationsTeamMember($member, $team, ['team.activity.view']);
    $event = (string) Str::uuid7();
    operationsFixture('team', 'team.updated', $actor, 'teams', 'team', $team->id, $team->id, 1, id: $event);
    operationsFixture('team', 'invitation_accepted', $actor, 'teams', 'team', team: $team->id, revision: 2);
    operationsFixture('team', 'team.updated', $actor, 'teams', 'team', $other->id, $other->id, 1);
    $base = '/api/v1/workspace/'.$team->id.'/operations';
    $this->actingAs($member, 'web')->withSession(operationsSession($member));
    $this->getJson($base.'/logs/scopes')->assertOk()->assertJsonPath('can_activity', true)->assertJsonPath('can_audit', false)->assertJsonCount(1, 'scopes');
    $this->getJson($base.'/logs/activity')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.scope.id', (string) $team->id)->assertJsonPath('data.0.id', $event);
    $this->getJson($base.'/logs/activity?scope=app')->assertNotFound();
    $this->getJson($base.'/logs/audit')->assertForbidden();
    $this->getJson('/api/v1/workspace/'.$other->id.'/operations/logs/activity')->assertNotFound();
    $this->getJson('/api/v1/operations/logs/activity')->assertForbidden();
    $this->actingAs($global, 'web')->withSession(operationsSession($global))->getJson('/api/v1/operations/logs/activity?module=teams')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/operations/logs/activity?scope='.$team->id)->assertNotFound();
    $this->actingAs($reviewer, 'web')->withSession(operationsSession($reviewer))->getJson('/api/v1/operations/logs/audit?scope='.$other->id)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.scope.id', (string) $other->id);
});

it('adds exact directory destinations only to authorized detail and never guesses role or deleted identities', function (): void {
    $viewer = operationsActor(['activity.view', 'audit.view']);
    $directoryViewer = operationsActor(['activity.view', 'audit.view', 'users.view', 'roles.view']);
    $operator = User::factory()->create(['name' => 'Same name']);
    $target = User::factory()->create(['name' => 'Same name']);
    $event = (string) Str::uuid7();
    operationsFixture('user', 'account_deactivated', $operator, 'users', 'account', (string) $target->id, id: $event);
    $roleEvent = operationsRoleEvent($operator);
    $base = '/api/v1/operations/logs';
    $this->actingAs($viewer, 'web')->withSession(operationsSession($viewer));
    $this->getJson($base.'/audit/event/'.$event)->assertOk()->assertJsonPath('actor.label', 'Same name')->assertJsonPath('target.label', 'Same name')->assertJsonPath('actor_destination', null)->assertJsonPath('target_destination', null)->assertJsonPath('references.event_id', $event);
    $this->actingAs($directoryViewer, 'web')->withSession(operationsSession($directoryViewer));
    $detail = $this->getJson($base.'/activity/event/'.$event)->assertOk()->assertJsonPath('actor_destination', ['kind' => 'user', 'user_id' => (string) $operator->id])->assertJsonPath('target_destination', ['kind' => 'user', 'user_id' => (string) $target->id])->assertJsonPath('references', null)->json();
    expect($detail)->not->toHaveKeys(['linked_actor_id', 'linked_target_user_id', 'linked_target_team_id']);
    expect(json_encode($detail))->not->toContain('PRIVATE_REASON');
    $this->getJson('/api/v1/users/'.$operator->id)->assertOk();
    $this->getJson('/api/v1/users/'.$target->id)->assertOk();
    $listing = $this->getJson($base.'/activity?module=users')->assertOk()->json('data');
    foreach ($listing as $row) {
        expect($row)->not->toHaveKeys(['actor_destination', 'target_destination', 'linked_actor_id', 'linked_target_user_id', 'linked_target_team_id']);
    }
    // No exact read-only role navigation exists; do not direct to its write editor.
    $this->getJson($base.'/audit/event/'.$roleEvent)->assertOk()->assertJsonPath('actor_destination.user_id', (string) $operator->id)->assertJsonPath('target_destination', null);
    $target->delete();
    $this->getJson($base.'/audit/event/'.$event)->assertOk()->assertJsonPath('target.label', 'Unavailable target')->assertJsonPath('target_destination', null)->assertJsonPath('actor_destination.user_id', (string) $operator->id);
    $operator->delete();
    $this->getJson($base.'/audit/event/'.$event)->assertOk()->assertJsonPath('actor_destination', null)->assertJsonPath('target_destination', null);
    $another = User::factory()->create();
    $anotherEvent = operationsRoleEvent($another, 'Second role');
    $directoryViewer->revokePermissionTo('users.view');
    $fresh = $directoryViewer->fresh();
    $this->actingAs($fresh, 'web')->withSession(operationsSession($fresh));
    $this->getJson($base.'/audit/event/'.$anotherEvent)->assertOk()->assertJsonPath('actor_destination', null)->assertJsonPath('target_destination', null);
    $this->getJson('/api/v1/users/'.$another->id)->assertForbidden();
});

it('limits Team destination to its exact eligible context without leaking global user links from workspace', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspaces not installed.');
    }
    $member = operationsActor(['users.view', 'activity.view', 'teams.view']);
    $reviewer = operationsActor(['activity.view', 'audit.view', 'teams.view', 'teams.activity.view', 'teams.activity.detail', 'users.view']);
    $team = Team::create(['name' => 'Link team', 'active' => true]);
    $other = Team::create(['name' => 'Other team', 'active' => true]);
    $actor = User::factory()->create();
    operationsTeamMember($member, $team, ['team.activity.view', 'team.activity.detail', 'team.audit.view', 'team.audit.detail']);
    $event = (string) Str::uuid7();
    $otherEvent = (string) Str::uuid7();
    $malformed = (string) Str::uuid7();
    foreach ([[$event, $team->id, $team->id], [$otherEvent, $other->id, $other->id], [$malformed, $team->id, $other->id]] as $index => [$id, $scope, $target]) {
        operationsFixture('team', 'team.updated', $actor, 'teams', 'team', $target, $scope, $index + 1, id: $id);
    }
    $workspace = '/api/v1/workspace/'.$team->id.'/operations/logs';
    $this->actingAs($member, 'web')->withSession(operationsSession($member));
    $this->getJson($workspace.'/activity/event/'.$event)->assertOk()->assertJsonPath('actor_destination', null)->assertJsonPath('target_destination', ['kind' => 'team', 'team_id' => (string) $team->id, 'context' => 'workspace']);
    $this->getJson($workspace.'/activity/event/'.$otherEvent)->assertNotFound();
    $this->getJson($workspace.'/audit/event/'.$malformed)->assertOk()->assertJsonPath('target_destination', null);
    $this->actingAs($reviewer, 'web')->withSession(operationsSession($reviewer));
    $base = '/api/v1/operations/logs';
    $this->getJson($base.'/activity/event/'.$event)->assertOk()->assertJsonPath('actor_destination', null)->assertJsonPath('target_destination', ['kind' => 'team', 'team_id' => (string) $team->id, 'context' => 'app']);
    $this->getJson('/api/v1/teams/'.$team->id)->assertOk();
    $reviewer->revokePermissionTo('teams.view');
    $fresh = $reviewer->fresh();
    $this->actingAs($fresh, 'web')->withSession(operationsSession($fresh));
    $this->getJson($base.'/activity/event/'.$event)->assertNotFound();
    DB::table('team_memberships')->where('user_id', $member->id)->where('team_id', $team->id)->update(['active' => false]);
    $this->actingAs($member->fresh(), 'web')->withSession(operationsSession($member));
    $this->getJson($workspace.'/activity/event/'.$event)->assertNotFound();
});

it('generates a private limited encrypted export, reauthorizes retrieval and prunes expired artifacts', function (): void {
    Queue::fake();
    $actor = operationsActor(['activity.view', 'activity.export']);
    $other = operationsActor(['activity.view', 'activity.export']);
    operationsRoleEvent($actor, '=SyntheticFormula');
    $base = '/api/v1/operations/logs/activity/export';
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $receipt = $this->postJson($base, ['filters' => ['module' => 'roles', 'search' => 'SyntheticFormula'], 'columns' => ['time', 'target', 'action', 'module']])->assertStatus(202)->assertJsonPath('state', 'queued')->json();
    Queue::assertPushed(BuildOperationsExport::class, fn ($job) => $job->id === $receipt['id']);
    $job = Queue::pushed(BuildOperationsExport::class)->first();
    $job->handle(app(OperationsExports::class));
    $this->getJson($base.'/'.$receipt['id'])->assertOk()->assertJsonPath('state', 'ready');
    $row = DB::table('operation_exports')->where('id', $receipt['id'])->first();
    expect($row->encrypted_csv)->not->toContain('SyntheticFormula');
    expect($row->encrypted_filters)->not->toContain('SyntheticFormula');
    $response = $this->get($base.'/'.$receipt['id'].'/download')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix');
    expect($response->getContent())->toContain("'=SyntheticFormula", 'Role updated', 'Roles')->not->toContain('DO_NOT_RETURN_RAW');
    $this->actingAs($other, 'web')->withSession(operationsSession($other))->getJson($base.'/'.$receipt['id'])->assertNotFound();
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $actor->revokePermissionTo('activity.export');
    $this->getJson($base.'/'.$receipt['id'])->assertForbidden();
    $actor->givePermissionTo('activity.export');
    $this->travel(25)->hours();
    $this->getJson($base.'/'.$receipt['id'])->assertNotFound();
    app(OperationsExports::class)->pruneExpired();
    $this->assertDatabaseMissing('operation_exports', ['id' => $receipt['id']]);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'operations_export', 'target_ref' => $receipt['id'], 'event' => 'downloaded']);
});

it('collects only opt-in aggregate allowlisted templates, suppresses small cohorts and returns actual measured percent/error histograms', function (): void {
    $actor = operationsActor(['analytics.view', 'users.view']);
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $base = '/api/v1/operations/analytics?scope=app&module=users';
    $this->getJson($base)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix')->assertJsonPath('collection_status', 'disabled')->assertJsonPath('summary.actions', null)->assertJsonPath('summary.p95_ms', null)->assertJsonPath('summary.error_rate', null);
    $this->getJson('/api/v1/users')->assertOk();
    $this->assertDatabaseCount('analytics_buckets', 0);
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
    expect(DB::table('analytics_adoption')->where('module', 'users')->count())->toBe(5);
    $this->assertDatabaseMissing('analytics_buckets', ['operation' => 'NOT_A_REAL_TEMPLATE']);
    expect(array_keys((array) DB::table('analytics_adoption')->first()))->toBe(['bucket_start', 'scope_key', 'module', 'cohort_key']);
    foreach ($body['health'] as $health) {
        if ($health['service'] !== 'API') {
            expect($health['status'])->not->toBe('healthy');
        }
    }
    $this->travel(91)->days();
    $telemetry->pruneExpired();
    $this->assertDatabaseCount('analytics_adoption', 0);
    $this->assertDatabaseCount('analytics_buckets', 0);
});

it('probes only opt-in local transport reachability and an actual queue heartbeat, expires stale samples and never stacks heartbeat jobs', function (): void {
    Queue::fake();
    $health = app(OperationsHealth::class);
    config(['queue.default' => 'database', 'mail.default' => 'array', 'broadcasting.default' => 'null']);
    $health->probe();
    Queue::assertNothingPushed();
    $this->assertDatabaseCount('operation_health', 0);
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
        expect(array_keys($report))->toBe(['API', 'Database', 'Queue', 'Scheduler', 'Mail', 'WebSocket']);
        expect($report['Database']['status'])->toBe('available')
            ->and($report['Scheduler']['status'])->toBe('unavailable')
            ->and($report['Scheduler']['checked_at'])->toBeNull();
        expect($report['Queue']['status'])->toBe('unavailable');
        expect($report['Mail']['status'])->toBe('available');
        expect($report['WebSocket']['status'])->toBe('not_configured');
        $job = Queue::pushed(OperationsQueueHeartbeat::class)->first();
        $job->handle($health);
        expect(array_column($health->report(), null, 'service')['Queue']['status'])->toBe('healthy');
        $event = collect(app(Schedule::class)->events())->firstWhere('description', 'probe-operations-health');
        // Native scheduler finish callback stamps only successful actual executions.
        $event->finish($this->app, 1);
        expect(array_column($health->report(), null, 'service')['Scheduler']['checked_at'])->toBeNull();
        $event->finish($this->app, 0);
        expect(array_column($health->report(), null, 'service')['Scheduler']['status'])->toBe('healthy');
        $this->travel(3)->minutes();
        expect(array_column($health->report(), null, 'service')['Scheduler']['status'])->toBe('degraded');
        $this->travel(3)->minutes();
        $report = array_column($health->report(), null, 'service');
        expect($report['Scheduler']['status'])->toBe('unavailable')
            ->and($report['Database']['status'])->toBe('unavailable');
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

it('recovers a lost database queue heartbeat without stacking a paused or reserved heartbeat', function (): void {
    config(['queue.default' => 'database', 'queue.connections.database.connection' => config('database.default'), 'queue.connections.database.table' => 'jobs', 'queue.connections.database.queue' => 'default', 'mail.default' => 'array', 'broadcasting.default' => 'null']);
    setRuntimeFixture('operations', ['analytics_enabled' => true]);
    $health = app(OperationsHealth::class);
    $health->probe();
    Queue::connection('database')->pop('default')->fire();
    expect(array_column($health->report(), null, 'service')['Queue']['status'])->toBe('healthy');
    $this->travel(1)->minute();
    $health->probe();
    $original = DB::table('operation_health')->where('service', 'Queue')->value('probe_id');
    expect($original)->not->toBeNull();
    $this->assertDatabaseCount('jobs', 1);
    $this->travel(6)->minutes();
    $health->probe();
    $this->assertDatabaseCount('jobs', 1);
    expect(DB::table('operation_health')->where('service', 'Queue')->value('probe_id'))->toBe($original);
    expect(array_column($health->report(), null, 'service')['Queue']['status'])->toBe('unavailable');
    $reserved = Queue::connection('database')->pop('default');
    expect($reserved)->not->toBeNull();
    $health->probe();
    $this->assertDatabaseCount('jobs', 1);
    // A lost/failed job is absent from the pending and reserved database queue.
    $reserved->delete();
    $health->probe();
    $replacement = DB::table('operation_health')->where('service', 'Queue')->value('probe_id');
    expect($replacement)->not->toBe($original);
    $this->assertDatabaseCount('jobs', 1);
    $health->completeHeartbeat($original);
    expect(DB::table('operation_health')->where('service', 'Queue')->value('probe_id'))->toBe($replacement);
    $next = Queue::connection('database')->pop('default');
    expect($next)->not->toBeNull();
    $next->fire();
    $this->assertDatabaseCount('jobs', 0);
    expect(array_column($health->report(), null, 'service')['Queue']['status'])->toBe('healthy');
    expect(DB::table('operation_health')->where('service', 'Queue')->value('probe_id'))->toBeNull();
});

it('separates exact Team list and detail permissions across Console, Workspace, global Operations and legacy summaries', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->assertDatabaseMissing('permissions', ['name' => 'teams.activity.detail']);
        $this->assertDatabaseMissing('permissions', ['name' => 'teams.audit.detail']);
        $actor = operationsActor(['activity.view']);
        $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
        $this->getJson('/api/v1/teams/'.Str::uuid7().'/operations/logs/scopes')->assertNotFound();

        return;
    }
    foreach (['teams.activity.detail', 'teams.audit.detail'] as $key) {
        $this->assertDatabaseHas('permissions', ['name' => $key]);
        $permissionId = DB::table('permissions')->where('name', $key)->value('id');
        $this->assertDatabaseMissing('role_has_permissions', ['permission_id' => $permissionId]);
    }
    $team = Team::create(['name' => 'Activity scope', 'active' => true]);
    $other = Team::create(['name' => 'Private scope', 'active' => true]);
    $actor = User::factory()->create(['name' => 'Synthetic operator']);
    $person = User::factory()->create(['name' => 'Synthetic target']);
    $actorMember = TeamMembership::create(['team_id' => $team->id, 'user_id' => $actor->id, 'active' => true, 'team_admin' => false]);
    $targetMember = TeamMembership::create(['team_id' => $team->id, 'user_id' => $person->id, 'active' => true, 'team_admin' => false]);
    $event = (string) Str::uuid7();
    $foreign = (string) Str::uuid7();
    operationsFixture('team', 'member.updated', $actor, 'teams', 'member', $targetMember->id, $team->id, 1, changes: [
        'team.assigned_roles' => ['before' => '0', 'after' => '1'], 'team.admin' => ['before' => null, 'after' => 'Disabled'],
    ], id: $event);
    operationsFixture('team', 'team.updated', $person, 'teams', 'team', $other->id, $other->id, 1, id: $foreign);
    $console = operationsActor(['teams.view', 'teams.activity.view', 'teams.audit.view', 'activity.view', 'audit.view']);
    $plain = operationsActor(['teams.view', 'activity.view', 'audit.view']);
    $teamOnlyConsole = operationsActor(['teams.view', 'teams.audit.view', 'teams.audit.detail']);
    $workspace = operationsActor([], console: false);
    $admin = operationsActor([], console: false);
    operationsTeamMember($workspace, $team, ['team.activity.view', 'team.audit.view', 'team.members.view']);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $admin->id, 'active' => true, 'team_admin' => true]);
    $consoleBase = '/api/v1/teams/'.$team->id.'/operations/logs';
    $workspaceBase = '/api/v1/workspace/'.$team->id.'/operations/logs';
    $global = '/api/v1/operations/logs';
    $this->actingAs($plain, 'web')->withSession(operationsSession($plain));
    $this->getJson($consoleBase.'/activity')->assertForbidden();
    $this->getJson($global.'/activity?module=teams')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson($global.'/audit?scope='.$team->id)->assertNotFound();
    $this->getJson($global.'/activity/event/'.$event)->assertNotFound();
    $this->actingAs($teamOnlyConsole, 'web')->withSession(operationsSession($teamOnlyConsole));
    $this->getJson($consoleBase.'/audit')->assertOk()->assertJsonPath('data.0.can_detail', true);
    $this->getJson($consoleBase.'/audit/event/'.$event)->assertOk();
    $this->getJson($global.'/audit')->assertForbidden();
    $this->getJson($global.'/audit/event/'.$event)->assertForbidden();
    $this->actingAs($console, 'web')->withSession(operationsSession($console));
    $this->getJson($consoleBase.'/scopes')->assertOk()->assertJsonPath('can_activity', true)->assertJsonPath('can_activity_detail', false)->assertJsonPath('can_audit_detail', false)->assertJsonPath('can_activity_export', false);
    $this->getJson($consoleBase.'/activity')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.actor.label', 'Synthetic operator')->assertJsonPath('data.0.target.label', 'Synthetic target')->assertJsonPath('data.0.can_detail', false)->assertJsonMissingPath('data.0.actor_destination');
    $this->getJson($consoleBase.'/audit/event/'.$event)->assertForbidden();
    $this->getJson($global.'/audit/event/'.$event)->assertForbidden();
    $legacy = $this->getJson('/api/v1/teams/'.$team->id.'/audit')->assertOk()->assertJsonMissingPath('items.0.details')->assertJsonMissingPath('items.0.actor_user_id')->json();
    expect(json_encode($legacy))->not->toContain('PRIVATE_SYNTHETIC_REASON');
    $console->givePermissionTo('teams.audit.detail');
    $this->actingAs($console->fresh(), 'web')->withSession(operationsSession($console->fresh()));
    $this->getJson($consoleBase.'/audit?scope=app')->assertNotFound();
    $this->getJson($consoleBase.'/audit')->assertOk()->assertJsonPath('data.0.can_detail', true);
    $detail = $this->getJson($consoleBase.'/audit/event/'.$event)->assertOk()->assertJsonPath('can_detail', true)->assertJsonPath('actor_destination.kind', 'team_member')->assertJsonPath('actor_destination.membership_id', $actorMember->id)->assertJsonPath('target_destination.membership_id', $targetMember->id)->assertJsonPath('target_destination.context', 'app')->json();
    expect(json_encode($detail))->not->toContain('PRIVATE_SYNTHETIC_REASON');
    $this->getJson($consoleBase.'/audit/event/'.$foreign)->assertNotFound();
    $this->getJson($consoleBase.'/activity/event/'.$event)->assertForbidden();
    $this->getJson($global.'/audit/event/'.$event)->assertOk();
    $console->revokePermissionTo('teams.audit.detail');
    $this->actingAs($console->fresh(), 'web')->withSession(operationsSession($console->fresh()));
    $this->getJson($global.'/audit/event/'.$event)->assertForbidden();
    $this->actingAs($admin, 'web')->withSession(operationsSession($admin));
    $this->getJson($workspaceBase.'/scopes')->assertOk()->assertJsonPath('can_activity', false)->assertJsonPath('can_audit', false);
    $this->getJson($workspaceBase.'/activity')->assertForbidden();
    $this->actingAs($workspace, 'web')->withSession(operationsSession($workspace));
    $this->getJson($workspaceBase.'/activity')->assertOk()->assertJsonPath('data.0.can_detail', false);
    $this->getJson($workspaceBase.'/activity/event/'.$event)->assertForbidden();
    $this->getJson($consoleBase.'/activity')->assertForbidden();
    $roleId = DB::table('team_role_assignments')->where('membership_id', TeamMembership::query()->where('user_id', $workspace->id)->value('id'))->value('team_role_id');
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $roleId, 'permission_key' => 'team.activity.detail']);
    $this->getJson($workspaceBase.'/activity/event/'.$event)->assertOk()->assertJsonPath('actor_destination.kind', 'team_member')->assertJsonPath('actor_destination.context', 'workspace')->assertJsonPath('target_destination.membership_id', $targetMember->id);
    $this->getJson($workspaceBase.'/activity/event/'.$foreign)->assertNotFound();
    $this->getJson($workspaceBase.'/audit/event/'.$event)->assertForbidden();
    DB::table('team_role_permissions')->where('team_role_id', $roleId)->where('permission_key', 'team.members.view')->delete();
    $this->getJson($workspaceBase.'/activity/event/'.$event)->assertOk()->assertJsonPath('actor_destination', null)->assertJsonPath('target_destination', null);
    DB::table('team_role_permissions')->where('team_role_id', $roleId)->where('permission_key', 'team.activity.detail')->delete();
    $this->getJson($workspaceBase.'/activity/event/'.$event)->assertForbidden();
});

it('reauthorizes team-containing global exports at queue execution status and download without exposing prior bytes', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspaces not installed.');
    }
    Queue::fake();
    $actor = operationsActor(['teams.view', 'teams.activity.view', 'activity.view', 'activity.export']);
    $team = Team::create(['name' => 'Export private team', 'active' => true]);
    operationsFixture('team', 'team.updated', $actor, 'teams', 'team', $team->id, $team->id, 1);
    $base = '/api/v1/operations/logs/activity/export';
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $receipt = $this->postJson($base, ['filters' => ['scope' => 'all', 'module' => 'teams']])->assertStatus(202)->json();
    $actor->revokePermissionTo('teams.activity.view');
    $this->actingAs($actor->fresh(), 'web')->withSession(operationsSession($actor->fresh()));
    $this->getJson($base.'/'.$receipt['id'])->assertForbidden();
    app(OperationsExports::class)->generate($receipt['id']);
    $this->assertDatabaseHas('operation_exports', ['id' => $receipt['id'], 'state' => 'failed', 'encrypted_csv' => null]);
    $actor->givePermissionTo('teams.activity.view');
    $this->actingAs($actor->fresh(), 'web')->withSession(operationsSession($actor->fresh()));
    $ready = $this->postJson($base, ['filters' => ['scope' => 'all', 'module' => 'teams']])->assertStatus(202)->json();
    app(OperationsExports::class)->generate($ready['id']);
    $this->getJson($base.'/'.$ready['id'])->assertOk()->assertJsonPath('state', 'ready');
    $this->get($base.'/'.$ready['id'].'/download')->assertOk();
    $actor->revokePermissionTo('teams.activity.view');
    $this->actingAs($actor->fresh(), 'web')->withSession(operationsSession($actor->fresh()));
    $this->getJson($base.'/'.$ready['id'])->assertForbidden();
    $this->getJson($base.'/'.$ready['id'].'/download')->assertForbidden();
    $this->postJson($base, ['filters' => ['scope' => $team->id]])->assertNotFound();
    $app = $this->postJson($base, ['filters' => ['scope' => 'all', 'module' => 'teams']])->assertStatus(202)->json();
    $this->assertDatabaseHas('operation_exports', ['id' => $app['id'], 'scope_key' => 'app']);
});

it('counts activity summary from the same authorized filtered projection before pagination, neutralizing only outcome', function (): void {
    $viewer = operationsActor(['activity.view']);
    $actor = User::factory()->create(['name' => 'Facet activity fixture']);
    $other = User::factory()->create(['name' => 'Unrelated actor']);
    foreach ([...array_fill(0, 23, 'ready'), 'failed', 'failed', 'queued', 'downloaded'] as $action) {
        operationsFixture('operations_export', $action, $actor, 'logs', 'export', (string) Str::uuid7());
    }
    foreach ([[$actor, now()->subDays(30)], [$other, now()]] as [$source, $time]) {
        operationsFixture('operations_export', 'ready', $source, 'logs', 'export', (string) Str::uuid7(), time: $time);
    }
    operationsRoleEvent($actor, 'Facet role');
    $this->actingAs($viewer, 'web')->withSession(operationsSession($viewer));
    $base = '/api/v1/operations/logs/activity?search=Facet%20activity%20fixture&module=logs&scope=app';
    $summary = ['total' => 26, 'outcomes' => ['succeeded' => 23, 'failed' => 2, 'queued' => 1, 'cancelled' => 0], 'scopes' => null];
    $this->getJson($base.'&outcome=succeeded&page=2&per_page=20')->assertOk()->assertJsonPath('total', 23)->assertJsonCount(3, 'data')->assertJsonPath('current_page', 2)->assertJsonPath('summary', $summary);
    $this->getJson($base.'&outcome=failed')->assertOk()->assertJsonPath('total', 2)->assertJsonPath('summary', $summary);
    $this->getJson($base.'&outcome=queued')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('summary', $summary);
    $this->getJson($base.'&outcome=cancelled')->assertOk()->assertJsonPath('total', 0)->assertJsonPath('summary', $summary);
    $this->getJson('/api/v1/operations/logs/activity?search=Facet%20activity%20fixture&module=roles')->assertOk()->assertJsonPath('summary.total', 1)->assertJsonPath('summary.outcomes.succeeded', 1);
    setRuntimeFixture('operations', ['activity_visibility_days' => 2]);
    $this->getJson('/api/v1/operations/logs/scopes')->assertOk()->assertJsonPath('log_options.activity.history_days', 2)->assertJsonPath('log_options.audit', null);
    $this->getJson($base)->assertOk()->assertJsonPath('summary', $summary);
});

it('counts audit app and permitted Team scopes before pagination and uses the selected scope for list and export', function (): void {
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    $viewer = operationsActor(['audit.view', 'audit.export', ...($teams ? ['teams.view', 'teams.audit.view'] : [])]);
    $appOnly = operationsActor(['audit.view']);
    $actor = User::factory()->create(['name' => 'Facet audit fixture']);
    operationsRoleEvent($actor, 'Audit fixture A');
    operationsRoleEvent($actor, 'Audit fixture B');
    $other = User::factory()->create(['name' => 'Unrelated actor']);
    operationsRoleEvent($other, 'Unrelated role');
    if ($teams) {
        $team = Team::create(['name' => 'Facet Team', 'active' => true]);
        $otherTeam = Team::create(['name' => 'Facet Other', 'active' => true]);
        foreach ([$team, $team, $otherTeam] as $i => $record) {
            operationsFixture('team', 'team.updated', $actor, 'teams', 'team', $record->id, $record->id, $i + 1);
        }
        operationsFixture('team', 'team.updated', $other, 'teams', 'team', $otherTeam->id, $otherTeam->id, 9);
    }
    $this->actingAs($viewer, 'web')->withSession(operationsSession($viewer));
    $base = '/api/v1/operations/logs/audit?search=Facet%20audit%20fixture';
    $summary = ['total' => $teams ? 5 : 2, 'outcomes' => null, 'scopes' => ['app' => 2, 'team' => $teams ? 3 : 0]];
    $this->getJson($base.'&scope=app')->assertOk()->assertJsonPath('total', 2)->assertJsonPath('summary', $summary);
    $this->getJson($base.'&scope=all')->assertOk()->assertJsonPath('total', $summary['total'])->assertJsonPath('summary', $summary);
    if ($teams) {
        $this->getJson('/api/v1/operations/logs/scopes')->assertOk()->assertJsonFragment(['id' => 'team', 'label' => 'Team scope']);
        $group = $this->getJson($base.'&scope=team')->assertOk()->assertJsonPath('total', 3)->assertJsonPath('summary', $summary)->json('data');
        expect(array_column($group, 'can_detail'))->toBe([false, false, false]);
        foreach ($group as $event) {
            expect($event['scope']['kind'])->toBe('team');
        }
        $this->getJson($base.'&scope='.$team->id)->assertOk()->assertJsonPath('total', 2)->assertJsonPath('summary', $summary);
        $this->getJson($base.'&scope=team&module=teams')->assertOk()->assertJsonPath('summary.scopes.app', 0)->assertJsonPath('summary.scopes.team', 3);
        $this->getJson('/api/v1/operations/logs/audit/event/'.$group[0]['id'])->assertForbidden();
        Queue::fake();
        $export = '/api/v1/operations/logs/audit/export';
        $job = $this->postJson($export, ['filters' => ['scope' => 'team', 'search' => 'Facet audit fixture'], 'columns' => ['target', 'scope']])->assertStatus(202)->json();
        app(OperationsExports::class)->generate($job['id']);
        $csv = $this->get($export.'/'.$job['id'].'/download')->assertOk()->getContent();
        expect($csv)->toContain('Facet Team', 'Facet Other')->not->toContain('Audit fixture A', 'Audit fixture B');
        $this->assertDatabaseHas('operation_exports', ['id' => $job['id'], 'scope_key' => 'team', 'row_count' => 3]);
        $viewer->revokePermissionTo('teams.audit.view');
        $this->actingAs($viewer->fresh(), 'web')->withSession(operationsSession($viewer->fresh()));
        $this->getJson($export.'/'.$job['id'])->assertNotFound();
    } else {
        $this->getJson($base.'&scope=team')->assertNotFound();
    }
    $this->actingAs($appOnly, 'web')->withSession(operationsSession($appOnly));
    $this->getJson($base.'&scope=all')->assertOk()->assertJsonPath('summary.scopes.app', 2)->assertJsonPath('summary.scopes.team', 0);
    $this->getJson($base.'&scope=team')->assertNotFound();
});

it('advertises exact Console Team exports only with existing global export and Team list authority', function (string $projection): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspaces not installed.');
    }
    Queue::fake();
    $qualified = operationsActor(['teams.view', 'teams.'.$projection.'.view', $projection.'.view', $projection.'.export']);
    $listOnly = operationsActor(['teams.view', 'teams.'.$projection.'.view']);
    $globalOnly = operationsActor(['teams.view', $projection.'.view', $projection.'.export']);
    $team = Team::create(['name' => 'Chosen export team', 'active' => true]);
    $other = Team::create(['name' => 'Other export team', 'active' => true]);
    foreach ([$team, $other] as $record) {
        operationsFixture('team', 'team.updated', $qualified, 'teams', 'team', $record->id, $record->id, 1);
    }
    operationsRoleEvent($qualified, 'Unrelated application role');
    $tab = '/api/v1/teams/'.$team->id.'/operations/logs';
    $export = '/api/v1/operations/logs/'.$projection.'/export';
    $input = ['filters' => ['scope' => (string) $team->id, 'module' => 'teams', 'search' => 'export team', 'direction' => 'asc'], 'columns' => ['target', 'action']];
    $this->actingAs($listOnly, 'web')->withSession(operationsSession($listOnly));
    $this->getJson($tab.'/scopes')->assertOk()->assertJsonPath('can_'.$projection.'_export', false);
    $this->getJson($tab.'/'.$projection)->assertOk()->assertJsonPath('can_export', false);
    $this->postJson($export, $input)->assertForbidden();
    $this->actingAs($globalOnly, 'web')->withSession(operationsSession($globalOnly));
    $this->getJson($tab.'/'.$projection)->assertForbidden();
    $this->postJson($export, $input)->assertNotFound();
    $this->actingAs($qualified, 'web')->withSession(operationsSession($qualified));
    $this->getJson($tab.'/scopes')->assertOk()->assertJsonPath('can_'.$projection.'_export', true);
    $this->getJson($tab.'/'.$projection.'?module=teams&search=export%20team&direction=asc')->assertOk()->assertJsonPath('can_export', true)->assertJsonPath('total', 1)->assertJsonPath('data.0.target.label', $team->name);
    $receipt = $this->postJson($export, $input)->assertStatus(202)->json();
    app(OperationsExports::class)->generate($receipt['id']);
    $this->getJson($export.'/'.$receipt['id'])->assertOk()->assertJsonPath('state', 'ready');
    $response = $this->get($export.'/'.$receipt['id'].'/download')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
    $csv = $response->getContent();
    expect($csv)->toContain('target,action', $team->name)->not->toContain($other->name, 'Unrelated application role', 'PRIVATE_EXPORT_TEST');
    $qualified->revokePermissionTo('teams.'.$projection.'.view');
    $fresh = $qualified->fresh();
    $this->actingAs($fresh, 'web')->withSession(operationsSession($fresh));
    $this->getJson($export.'/'.$receipt['id'])->assertNotFound();
    $this->get($export.'/'.$receipt['id'].'/download')->assertNotFound();
})->with(['activity', 'audit']);

it('combines registered advanced log conditions and keeps detail-only changed keys out of export', function (): void {
    Queue::fake();
    $actor = operationsActor(['activity.view', 'activity.export', 'audit.view', 'audit.export']);
    $operator = User::factory()->create(['name' => 'Synthetic analyst']);
    $changed = operationsRoleEvent($operator, 'Changed fixture');
    $unchanged = operationsRoleEvent($operator, 'Unchanged fixture', changed: false);
    $old = operationsRoleEvent($operator, 'Old changed fixture', now()->subDays(40));
    $base = '/api/v1/operations/logs';
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $params = ['scope' => 'app', 'actor_kind' => 'account', 'target_type' => 'role', 'action' => 'role.role_updated', 'event_ref' => $changed];
    $encoded = http_build_query($params);
    $this->getJson($base.'/activity?'.$encoded)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $changed)->assertJsonPath('summary.total', 1);
    $this->getJson($base.'/activity?'.http_build_query([...$params, 'actor_kind' => 'system']))->assertOk()->assertJsonPath('total', 0);
    $this->getJson($base.'/activity?actor_kind=unknown')->assertUnprocessable();
    $this->getJson($base.'/audit?changed_key=token')->assertUnprocessable();
    $this->getJson($base.'/activity?changed_key=role.name')->assertUnprocessable();
    $body = $this->getJson($base.'/audit?scope=app&changed_key=role.name&target_type=role')->assertOk()
        ->assertJsonPath('total', 1)->assertJsonPath('summary.total', 1)->assertJsonPath('can_export', false)->assertJsonPath('data.0.id', $changed)->json();
    expect(json_encode($body))->not->toContain('NEVER_EXPOSE', 'DO_NOT_RETURN_RAW');
    $this->getJson($base.'/audit?scope=app&changed_key=role.description')->assertOk()->assertJsonPath('total', 1);
    $this->getJson($base.'/audit?scope=app&changed_key=role.name&event_ref='.$old)->assertOk()->assertJsonPath('total', 0);
    $this->getJson($base.'/audit?'.http_build_query(['scope' => 'app', 'changed_key' => 'role.name', 'from' => now()->subDays(40)->toDateString(), 'to' => now()->toDateString()]))->assertUnprocessable();
    $this->postJson($base.'/audit/export', ['filters' => ['scope' => 'app', 'changed_key' => 'role.name']])->assertUnprocessable();
    $job = $this->postJson($base.'/activity/export', ['filters' => $params, 'columns' => ['target']])->assertAccepted()->json();
    app(OperationsExports::class)->generate($job['id']);
    $csv = $this->get($base.'/activity/export/'.$job['id'].'/download')->assertOk()->getContent();
    expect($csv)->toContain('Changed fixture')->not->toContain('Unchanged fixture');
});

it('requires exact audit detail authority before searching normalized Team change evidence', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspaces not installed.');
    }
    $actor = operationsActor(['audit.view', 'teams.view', 'teams.audit.view']);
    $team = Team::create(['name' => 'Own fixture team', 'active' => true]);
    $other = Team::create(['name' => 'Other fixture team', 'active' => true]);
    $ownEvent = (string) Str::uuid7();
    $foreign = (string) Str::uuid7();
    foreach ([[$team, $ownEvent], [$other, $foreign]] as [$record, $id]) {
        operationsFixture('team', 'team.updated', $actor, 'teams', 'team', $record->id, $record->id, 1, changes: ['team.access_requests_open' => ['before' => 'Disabled', 'after' => 'Enabled']], id: $id);
    }
    $console = '/api/v1/teams/'.$team->id.'/operations/logs/audit';
    $global = '/api/v1/operations/logs/audit';
    $params = '?changed_key=team.access_requests_open';
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $this->getJson($console.'?target_type=team')->assertOk()->assertJsonPath('total', 1);
    $this->getJson($console.$params)->assertForbidden();
    $this->getJson($global.$params)->assertForbidden();
    $this->getJson($global.$params.'&scope=app')->assertOk()->assertJsonPath('total', 0)->assertJsonPath('summary.total', 0);
    $actor->givePermissionTo('teams.audit.detail');
    $this->actingAs($actor->fresh(), 'web')->withSession(operationsSession($actor->fresh()));
    $this->getJson($console.$params)->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $ownEvent);
    $this->getJson($console.$params.'&event_ref='.$foreign)->assertOk()->assertJsonPath('total', 0);
    $this->getJson($global.$params.'&scope='.$team->id)->assertOk()->assertJsonPath('total', 1)->assertJsonPath('summary.total', 1);
});

it('finds normalized settings boolean and integer changes without searching raw values', function (): void {
    $actor = operationsActor(['audit.view']);
    $operator = User::factory()->create();
    $changed = operationsFixture('settings_runtime', 'updated', $operator, 'settings', 'policy', revision: 998, domain: 'authentication', changes: [
        'settings.allow_username_edit' => ['before' => 'Enabled', 'after' => 'Disabled'],
        'settings.password_expiry_days' => ['before' => 'Off', 'after' => '30'],
    ]);
    operationsFixture('settings_runtime', 'updated', $operator, 'settings', 'policy', revision: 999, domain: 'authentication');
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $base = '/api/v1/operations/logs/audit?scope=app&changed_key=settings.';
    foreach (['allow_username_edit', 'password_expiry_days'] as $key) {
        $body = $this->getJson($base.$key)->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $changed)->json();
        expect(json_encode($body))->not->toContain('NEVER_EXPOSE', 'CHANGED');
    }
});

it('projects only canonical bundled team icon changes to authorized audit details', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team workspaces not installed.');
    }
    $actor = operationsActor(['audit.view', 'teams.view', 'teams.audit.view']);
    $team = Team::create(['name' => 'Icon fixture team', 'active' => true]);
    $id = (string) Str::uuid7();
    operationsFixture('team', 'team.updated', $actor, 'teams', 'team', $team->id, $team->id, 1, changes: ['team.icon' => ['before' => null, 'after' => 'lucide:book']], id: $id);
    $url = '/api/v1/teams/'.$team->id.'/operations/logs/audit/event/'.$id;
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $this->getJson($url)->assertForbidden();
    $actor->givePermissionTo('teams.audit.detail');
    $actor = $actor->fresh();
    $this->actingAs($actor, 'web')->withSession(operationsSession($actor));
    $result = $this->getJson($url)->assertOk()->assertJsonPath('changes.0.field', 'Team icon')->assertJsonPath('changes.0.before', null)->assertJsonPath('changes.0.after', 'lucide:book')->json();
    expect(json_encode($result))->not->toContain('PRIVATE_FIXTURE');
});

it('restricts managed transport probes to exact private service identities and never probes other destinations', function (): void {
    config(['operations.health_compose_topology' => null]);
    expect(OperationsHealth::transportAllowed('Mail', '127.0.0.1', 2525))->toBeTrue()
        ->and(OperationsHealth::transportAllowed('WebSocket', 'reverb', 8080))->toBeFalse();
    config(['operations.health_compose_topology' => 'dev']);
    expect(OperationsHealth::transportAllowed('Mail', 'mailpit', 1025))->toBeTrue()
        ->and(OperationsHealth::transportAllowed('WebSocket', 'reverb', 8080))->toBeTrue()
        ->and(OperationsHealth::transportAllowed('Mail', 'reverb', 8080))->toBeFalse()
        ->and(OperationsHealth::transportAllowed('WebSocket', 'reverb', 443))->toBeFalse()
        ->and(OperationsHealth::transportAllowed('Mail', 'smtp.example.test', 587))->toBeFalse()
        ->and(OperationsHealth::transportAllowed('WebSocket', '10.0.0.5', 8080))->toBeFalse();
    config(['operations.health_compose_topology' => 'production']);
    expect(OperationsHealth::transportAllowed('WebSocket', 'reverb', 8080))->toBeTrue()
        ->and(OperationsHealth::transportAllowed('Mail', 'mailpit', 1025))->toBeFalse();
    foreach (['10.0.1.8', '172.16.0.2', '172.31.255.254', '192.168.1.1'] as $address) {
        expect(OperationsHealth::privateBridgeAddress($address))->toBeTrue();
    }
    foreach (['127.0.0.1', '172.32.1.1', '8.8.8.8', '169.254.169.254', '::1', 'reverb'] as $address) {
        expect(OperationsHealth::privateBridgeAddress($address))->toBeFalse();
    }
    setRuntimeFixture('operations', ['analytics_enabled' => true]);
    config(['queue.default' => 'sync', 'mail.default' => 'smtp', 'mail.mailers.smtp.host' => 'smtp.example.test', 'mail.mailers.smtp.port' => 587, 'mail.mailers.smtp.url' => null,
        'broadcasting.default' => 'reverb', 'broadcasting.connections.reverb.options.host' => 'external.example.test', 'broadcasting.connections.reverb.options.port' => 443]);
    $health = app(OperationsHealth::class);
    $health->probe();
    $report = array_column($health->report(), null, 'service');
    expect($report['Mail']['checked_at'])->toBeNull()
        ->and($report['WebSocket']['checked_at'])->toBeNull()
        ->and(DB::table('operation_health')->whereIn('service', ['Mail', 'WebSocket'])->exists())->toBeFalse();
});

it('records a failed database query as degraded only when evidence remains persistable', function (): void {
    setRuntimeFixture('operations', ['analytics_enabled' => true]);
    config(['queue.default' => 'sync', 'mail.default' => 'array', 'broadcasting.default' => 'null']);
    DB::connection()->beforeExecuting(function (string $query): void {
        if ($query === 'SELECT 1 AS probe') {
            throw new RuntimeException('synthetic probe failed');
        }
    });
    $health = app(OperationsHealth::class);
    $health->probe();
    $report = array_column($health->report(), null, 'service');
    expect($report['Database']['status'])->toBe('degraded')
        ->and($report['Database']['checked_at'])->not->toBeNull()
        ->and(json_encode($report))->not->toContain('synthetic probe failed');
    config(['operations.health_scheduler_expected' => false]);
    $health->recordSchedulerRun();
    $report = array_column($health->report(), null, 'service');
    expect($report['Scheduler']['status'])->toBe('not_configured')
        ->and($report['Scheduler']['checked_at'])->toBeNull();
});
