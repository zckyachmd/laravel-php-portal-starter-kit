<?php

use App\Enums\Installation\TeamsMode;
use App\Jobs\SendAuthorizationInvalidation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Realtime\AuthorizationInvalidation;
use App\Services\Realtime\Invalidation;
use App\Support\Installation\ProductProfile;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

function authorityRealtimeConfiguration(): void
{
    setForceMfaFixture(false);
    config([
        'session.driver' => 'database', 'realtime.enabled' => true, 'realtime.presence_enabled' => false,
        'app.url' => 'http://localhost:5173', 'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app', 'broadcasting.connections.reverb.key' => 'fixture-key', 'broadcasting.connections.reverb.secret' => 'fixture-secret',
        'broadcasting.connections.reverb.options.host' => '127.0.0.1', 'broadcasting.connections.reverb.options.port' => 8080, 'broadcasting.connections.reverb.options.scheme' => 'http',
    ]);
    app('session')->forgetDrivers();
    Queue::fake();
}

function authorityActor(array $permissions): User
{
    $user = User::factory()->create();
    $user->givePermissionTo(['admin.console.enter', ...$permissions]);

    return $user;
}

function authorityRole(string $name, array $permissions): Role
{
    $role = Role::create(['name' => $name, 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($name), 'version' => 1]);
    $role->syncPermissions($permissions);

    return $role;
}

it('enqueues only committed exact affected app roles, assignment and removal revisions', function (): void {
    authorityRealtimeConfiguration();
    $actor = authorityActor(['roles.view', 'roles.manage', 'users.view', 'users.assign', 'modules.view']);
    $target = User::factory()->create();
    $unrelated = User::factory()->create();
    $role = authorityRole('Fixture role', ['modules.view']);
    $target->assignRole($role);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $payload = ['name' => 'Fixture role', 'description' => null, 'permissions' => ['admin.console.enter'], 'version' => 1];
    $this->patchJson('/api/v1/roles/'.$role->id, $payload)->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, fn ($job) => $job->accountIds === [(string) $target->id]);
    expect((int) $target->fresh()->access_revision)->toBe(2);
    expect((int) $unrelated->fresh()->access_revision)->toBe(1);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson('/api/v1/roles/'.$role->id.'/archive', ['version' => 2])->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, 2);
    expect((int) $target->fresh()->access_revision)->toBe(3);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson('/api/v1/roles/'.$role->id.'/restore', ['version' => 3])->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, 2); // restoration does not restore old assignments
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson('/api/v1/users/'.$target->id.'/app-roles', ['version' => 3, 'role_ids' => [(string) $role->id]])->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, 3);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson('/api/v1/users/'.$target->id.'/app-roles', ['version' => 4, 'role_ids' => []])->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, 4);
    expect((int) $target->fresh()->access_revision)->toBe(5);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson('/api/v1/users/'.$target->id.'/app-roles', ['version' => 4, 'role_ids' => []])->assertConflict();
    Queue::assertPushed(SendAuthorizationInvalidation::class, 4);
    DB::beginTransaction();
    app(AuthorizationInvalidation::class)->accounts([(string) $unrelated->id]);
    DB::rollBack();
    Queue::assertPushed(SendAuthorizationInvalidation::class, 4);
});

it('sends only own active session channels after admission loss without private payload or expired sessions', function (): void {
    authorityRealtimeConfiguration();
    $target = User::factory()->create(['access_revision' => 4]); // no admission remains
    $unrelated = authorityActor([]);
    $id = str_repeat('a', 40);
    foreach ([[$target, $id, now()->timestamp], [$target, str_repeat('b', 40), now()->subHours(4)->timestamp], [$unrelated, str_repeat('c', 40), now()->timestamp]] as [$user, $session, $last]) {
        DB::table('sessions')->insert(['id' => $session, 'user_id' => $user->id, 'payload' => 'unused', 'last_activity' => $last]);
    }
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->once()->with([Invalidation::channel($target, $id)], 'portal.invalidate', ['topic' => 'authorization', 'version' => 4]);
    Broadcast::shouldReceive('connection')->once()->with('reverb')->andReturn($broadcaster);
    (new SendAuthorizationInvalidation([(string) $target->id]))->handle();
});

it('revises exact Team members after definition, membership, archive and restore changes', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    authorityRealtimeConfiguration();
    $actor = authorityActor(['teams.view', 'teams.manage', 'teams.roles.manage', 'teams.members.manage']);
    $target = User::factory()->create();
    $other = User::factory()->create();
    $team = Team::create(['name' => 'Authority fixture', 'description' => '', 'active' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $actor->id, 'active' => true, 'team_admin' => true]);
    $member = TeamMembership::create(['team_id' => $team->id, 'user_id' => $target->id, 'active' => true, 'team_admin' => false]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Member fixture', 'active' => true]);
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.view']);
    TeamRoleAssignment::create(['team_id' => $team->id, 'team_role_id' => $role->id, 'membership_id' => $member->id]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $url = '/api/v1/teams/'.$team->id;
    $this->patchJson($url.'/roles/'.$role->id, ['version' => 1, 'name' => 'Updated fixture', 'description' => '', 'permissions' => []])->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, fn ($job) => $job->accountIds === [(string) $target->id]);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson($url.'/archive', ['version' => 2, 'reason' => 'Fixture archive'])->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, fn ($job) => in_array((string) $target->id, $job->accountIds, true) && in_array((string) $actor->id, $job->accountIds, true) && ! in_array((string) $other->id, $job->accountIds, true));
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson($url.'/restore', ['version' => 3, 'reason' => 'Fixture restore'])->assertOk();
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson($url.'/members/'.$member->id.'/remove', ['version' => 4, 'reason' => 'Fixture remove'])->assertOk();
    Queue::assertPushed(SendAuthorizationInvalidation::class, 4);
    expect((int) $target->fresh()->access_revision)->toBe(5);
    expect((int) $other->fresh()->access_revision)->toBe(1);
});

it('rechecks a restricted own session without renewal while ordinary activity still renews', function (): void {
    authorityRealtimeConfiguration();
    config(['session.block' => true, 'session.block_store' => 'array']);
    $user = User::factory()->create();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'password'])->assertOk();
    $id = session()->getId();
    $cookie = config('session.cookie');
    $this->withCredentials()->withCookie($cookie, $id);
    $before = DB::table('sessions')->where('id', $id)->first();
    expect($before)->not->toBeNull();
    $this->travel(30)->seconds();
    Auth::forgetGuards();
    $this->getJson('/api/v1/auth/session?background=1')->assertOk()->assertJsonPath('state', 'access_required')->assertJsonPath('capabilities', [])->assertCookieMissing($cookie);
    $user->givePermissionTo('admin.console.enter');
    $this->travel(30)->seconds();
    Auth::forgetGuards();
    $this->getJson('/api/v1/auth/session?background=1')->assertOk()->assertJsonPath('state', 'authenticated')->assertCookieMissing($cookie);
    $after = DB::table('sessions')->where('id', $id)->first();
    expect($after->last_activity)->toBe($before->last_activity);
    expect($after->payload)->toBe($before->payload);
    Auth::forgetGuards();
    $this->getJson('/api/v1/auth/session')->assertOk()->assertCookie($cookie)->assertJsonPath('state', 'authenticated');
    expect((int) DB::table('sessions')->where('id', $id)->value('last_activity'))->toBeGreaterThan((int) $before->last_activity);
});

it('background access checks cannot revive an expired session', function (): void {
    authorityRealtimeConfiguration();
    $user = User::factory()->create();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'password'])->assertOk();
    $id = session()->getId();
    $cookie = config('session.cookie');
    $this->withCredentials()->withCookie($cookie, $id);
    $this->travel((int) config('session.lifetime') + 1)->minutes();
    Auth::forgetGuards();
    app('session')->forgetDrivers();
    app()->forgetInstance('session.store');
    $this->getJson('/api/v1/auth/session?background=1')->assertOk()->assertJsonPath('state', 'guest')->assertJsonPath('user', null)->assertCookieMissing($cookie);
    expect(DB::table('sessions')->where('user_id', $user->id)->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)->exists())->toBeFalse();
});
