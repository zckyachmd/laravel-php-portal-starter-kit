<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AccessRequestService;
use App\Services\Auth\PortalSession;
use App\Services\Teams\TeamMembershipService;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function admissionUser(array $permissions = []): User
{
    $user = User::factory()->create();
    if ($permissions !== []) {
        $user->givePermissionTo($permissions);
    }

    return $user;
}

function admissionSession(User $user, bool $fresh = false): array
{
    return [
        'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user),
        'auth.password_confirmed_at' => $fresh ? now()->timestamp : null,
    ];
}

function admissionAppRole(string $name, array $permissions): Role
{
    $role = Role::create(['name' => $name, 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($name), 'version' => 1]);
    $role->syncPermissions($permissions);

    return $role;
}

function admissionTeamRole(Team $team): TeamRole
{
    $role = TeamRole::create(['team_id' => $team->getKey(), 'name' => 'Business reader', 'active' => true]);
    DB::table('team_role_permissions')->insert(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'permission_key' => 'team.members.view']);

    return $role;
}

it('enforces one pending team request and exact role revision, grants only the requested team', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team-mode scenario.');
    }
    $team = Team::create(['name' => 'Operations', 'active' => true, 'access_requests_open' => true]);
    $other = Team::create(['name' => 'Quality', 'active' => true, 'access_requests_open' => true]);
    $role = admissionTeamRole($team);
    $target = admissionUser();
    $manager = admissionUser([PortalSession::ENTRY_PERMISSION, 'teams.view', 'teams.members.manage', 'teams.requests.manage']);
    $ordinary = admissionUser([PortalSession::ENTRY_PERMISSION]);
    $this->withSession(admissionSession($ordinary))->actingAs($ordinary, 'web');
    $this->getJson('/api/v1/access/request/targets')->assertForbidden();
    $this->postJson('/api/v1/access/request', ['team_id' => $team->id])->assertForbidden();
    $this->postJson('/api/v1/access/request', ['team_id' => (string) Str::uuid7()])->assertForbidden();
    $this->withSession(admissionSession($target))->actingAs($target, 'web');
    $this->getJson('/api/v1/access/request/targets')->assertOk()->assertJsonPath('scope', 'team');
    $id = $this->postJson('/api/v1/access/request', ['team_id' => $team->id, 'reason' => 'Work scope'])->assertCreated()->assertJsonPath('request.state', 'pending')->json('request.id');
    $this->postJson('/api/v1/access/request', ['team_id' => $other->id])->assertConflict();
    $this->getJson('/api/v1/access/request')->assertOk()->assertJsonPath('request.id', $id)->assertJsonMissingPath('request.review_reason');

    $this->withSession(admissionSession($manager))->actingAs($manager, 'web');
    $this->getJson('/api/v1/users/access-requests')->assertNotFound();
    $this->getJson('/api/v1/teams/'.$team->id.'/access-requests')->assertOk()->assertJsonPath('data.0.id', $id);
    $this->getJson('/api/v1/teams/'.$team->id.'/access-requests/'.$id.'/roles')->assertOk()->assertJsonPath('items.0.id', $role->id)->assertJsonPath('items.0.version', 1);
    $review = ['version' => 1, 'decision' => 'approve', 'role_id' => $role->id, 'role_version' => 1];
    $this->postJson('/api/v1/teams/'.$team->id.'/access-requests/'.$id.'/review', $review)->assertStatus(423);
    $this->withSession(admissionSession($manager, true));
    $this->postJson('/api/v1/teams/'.$other->id.'/access-requests/'.$id.'/review', $review)->assertNotFound();
    $this->postJson('/api/v1/teams/'.$team->id.'/access-requests/'.$id.'/review', [...$review, 'role_version' => 2])->assertConflict();
    $this->assertDatabaseMissing('team_memberships', ['user_id' => $target->id]);
    $this->postJson('/api/v1/teams/'.$team->id.'/access-requests/'.$id.'/review', $review)->assertOk()->assertJsonPath('request.state', 'approved')->assertJsonPath('request.role_id', $role->id);
    $this->assertDatabaseHas('team_memberships', ['team_id' => $team->id, 'user_id' => $target->id, 'active' => true]);
    $this->assertDatabaseMissing('team_memberships', ['team_id' => $other->id, 'user_id' => $target->id]);
    $this->assertDatabaseHas('access_requests', ['id' => $id, 'pending_user_id' => null]);
    expect($target->fresh()->getAllPermissions()->pluck('name')->all())->toBe([]);
    expect($target->fresh()->access_revision)->toBe(2);
    $this->withSession(admissionSession($manager, true));
    $this->postJson('/api/v1/teams/'.$team->id.'/access-requests/'.$id.'/review', $review)->assertConflict();
});

it('rejects without grant and supersedes a pending onboarding request when any admission is granted', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team-mode scenario.');
    }
    $team = Team::create(['name' => 'Operations', 'active' => true, 'access_requests_open' => true]);
    $other = Team::create(['name' => 'Quality', 'active' => true, 'access_requests_open' => true]);
    $role = admissionTeamRole($team);
    $otherRole = admissionTeamRole($other);
    $target = admissionUser();
    $manager = admissionUser([PortalSession::ENTRY_PERMISSION, 'teams.view', 'teams.members.manage', 'teams.requests.manage']);
    $this->withSession(admissionSession($target))->actingAs($target, 'web');
    $id = $this->postJson('/api/v1/access/request', ['team_id' => $team->id])->assertCreated()->json('request.id');
    $this->withSession(admissionSession($manager, true))->actingAs($manager, 'web');
    $this->postJson('/api/v1/teams/'.$team->id.'/access-requests/'.$id.'/review', ['version' => 1, 'decision' => 'reject', 'reason' => 'Not eligible', 'role_id' => $role->id])->assertUnprocessable();
    $this->postJson('/api/v1/teams/'.$team->id.'/access-requests/'.$id.'/review', ['version' => 1, 'decision' => 'reject', 'reason' => 'Not eligible'])->assertOk()->assertJsonPath('request.state', 'rejected')->assertJsonPath('request.role_id', null);
    $this->assertDatabaseMissing('team_memberships', ['user_id' => $target->id]);
    $this->withSession(admissionSession($target))->actingAs($target, 'web');
    $this->getJson('/api/v1/access/request')->assertOk()->assertJsonMissingPath('request.review_reason');
    $pending = $this->postJson('/api/v1/access/request', ['team_id' => $other->id])->assertCreated()->json('request.id');
    DB::transaction(function () use ($manager, $target, $team, $role): void {
        AccessMutationLock::acquire();
        $membership = app(TeamMembershipService::class);
        $locked = $membership->lockTeam($team->id);
        $membership->grantLocked($locked, $target, [$role->id]);
        app(AccessRequestService::class)->supersedeByDirectAssignmentLocked($manager, $target, $locked);
    });
    $this->assertDatabaseHas('access_requests', ['id' => $pending, 'state' => 'superseded']);
    $this->withSession(admissionSession($target->fresh()))->actingAs($target->fresh(), 'web');
    $this->postJson('/api/v1/access/request', ['team_id' => $other->id])->assertForbidden();
    DB::transaction(function () use ($manager, $target, $other, $otherRole): void {
        AccessMutationLock::acquire();
        $membership = app(TeamMembershipService::class);
        $locked = $membership->lockTeam($other->id);
        $membership->grantLocked($locked, $target, [$otherRole->id]);
        app(AccessRequestService::class)->supersedeByDirectAssignmentLocked($manager, $target, $locked);
    });
    $this->assertDatabaseHas('access_requests', ['id' => $pending, 'state' => 'superseded', 'reviewed_by_user_id' => null, 'team_role_id' => null, 'pending_user_id' => null]);
});

it('requires verified gated application account and exact entry-capable role in app-only mode', function (): void {
    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('App-only scenario.');
    }
    $target = admissionUser();
    $manager = admissionUser([PortalSession::ENTRY_PERMISSION, 'users.view', 'users.assign', 'users.requests.manage']);
    $role = admissionAppRole('Entry', [PortalSession::ENTRY_PERMISSION]);
    $this->withSession(admissionSession($target))->actingAs($target, 'web');
    $this->getJson('/api/v1/access/request/targets')->assertOk()->assertJsonPath('scope', 'app');
    $id = $this->postJson('/api/v1/access/request', ['reason' => 'Work'])->assertCreated()->json('request.id');
    $this->postJson('/api/v1/access/request', [])->assertConflict();
    $this->withSession(admissionSession($manager, true))->actingAs($manager, 'web');
    $this->getJson('/api/v1/users/access-requests/'.$id.'/roles')->assertOk()->assertJsonPath('items.0.id', (string) $role->id);
    $this->postJson('/api/v1/users/access-requests/'.$id.'/review', ['version' => 1, 'decision' => 'approve', 'role_id' => (string) $role->id, 'role_version' => 1])->assertOk()->assertJsonPath('request.state', 'approved');
    expect($target->fresh()->hasPermissionTo(PortalSession::ENTRY_PERMISSION))->toBeTrue();
    $this->assertDatabaseHas('access_requests', ['id' => $id, 'pending_user_id' => null, 'app_role_id' => $role->id]);
});

it('projects own access requests without reviewer identity or reason and keeps manager rows exact to the installed scope', function (): void {
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    $team = $teams ? Team::create(['name' => 'Synthetic requests open', 'active' => true, 'access_requests_open' => true]) : null;
    $otherTeam = $teams ? Team::create(['name' => 'Synthetic requests closed', 'active' => true, 'access_requests_open' => false]) : null;
    $target = admissionUser();
    $manager = admissionUser([PortalSession::ENTRY_PERMISSION, ...($teams ? ['teams.view', 'teams.members.manage', 'teams.requests.manage'] : ['users.view', 'users.assign', 'users.requests.manage'])]);
    $ordinary = admissionUser([PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($target, 'web')->withSession(admissionSession($target));
    $this->getJson('/api/v1/access/request')->assertOk()->assertExactJson(['request' => null]);
    $this->getJson('/api/v1/access/request/targets')->assertOk()->assertExactJson([
        'scope' => $teams ? 'team' : 'app', 'teams' => $teams ? [['id' => (string) $team->id, 'name' => $team->name]] : [],
    ]);
    $created = $this->postJson('/api/v1/access/request', ['team_id' => $team?->id, 'reason' => 'Synthetic request reason'])->assertCreated()->json('request');
    $expected = [
        'id' => $created['id'], 'user_id' => (string) $target->id, 'scope' => $teams ? 'team' : 'app',
        'team_id' => $team?->id, 'team_name' => $team?->name, 'state' => 'pending', 'role_id' => null, 'role_name' => null,
        'request_reason' => 'Synthetic request reason', 'version' => 1, 'created_at' => $created['created_at'],
    ];
    $this->getJson('/api/v1/access/request')->assertOk()->assertExactJson(['request' => $expected]);
    $path = $teams ? '/api/v1/teams/'.$team->id.'/access-requests' : '/api/v1/users/access-requests';
    $this->actingAs($ordinary, 'web')->withSession(admissionSession($ordinary));
    $this->getJson('/api/v1/access/request')->assertOk()->assertExactJson(['request' => null]);
    $this->getJson($path)->assertStatus($teams ? 404 : 403);
    $this->actingAs($manager, 'web')->withSession(admissionSession($manager));
    $managerExpected = [...$expected, 'user_name' => $target->name, 'user_email' => $target->email, 'review_reason' => null];
    $this->getJson($path)->assertOk()->assertExactJson(['data' => [$managerExpected], 'current_page' => 1, 'last_page' => 1, 'per_page' => 30, 'total' => 1]);
    if ($teams) {
        $this->getJson('/api/v1/teams/'.$otherTeam->id.'/access-requests')->assertOk()->assertJsonPath('total', 0);
    }
    $this->withSession(admissionSession($manager, true));
    $this->postJson($path.'/'.$created['id'].'/review', ['version' => 1, 'decision' => 'reject', 'reason' => 'Synthetic private review'])->assertOk()->assertJsonPath('request.review_reason', 'Synthetic private review');
    $this->actingAs($target, 'web')->withSession(admissionSession($target));
    $this->getJson('/api/v1/access/request')->assertOk()->assertExactJson(['request' => [...$expected, 'state' => 'rejected', 'version' => 2]]);
});

it('keeps access-request cancellation owner-only and consumes manager proof only after a committed review', function (): void {
    $teams = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    $team = $teams ? Team::create(['name' => 'Synthetic review boundary', 'active' => true, 'access_requests_open' => true]) : null;
    $target = admissionUser();
    $other = admissionUser();
    $manager = admissionUser([PortalSession::ENTRY_PERMISSION, ...($teams ? ['teams.view', 'teams.members.manage', 'teams.requests.manage'] : ['users.view', 'users.assign', 'users.requests.manage'])]);
    $own = '/api/v1/access/request';
    $this->actingAs($target, 'web')->withSession(admissionSession($target));
    $first = $this->postJson($own, ['team_id' => $team?->id])->assertCreated()->json('request.id');
    $this->actingAs($other, 'web')->withSession(admissionSession($other));
    $this->deleteJson($own.'/'.$first, ['version' => 1])->assertNotFound();
    $second = $this->postJson($own, ['team_id' => $team?->id])->assertCreated()->json('request.id');
    $this->deleteJson($own.'/'.$second, ['version' => 2])->assertConflict();
    $this->deleteJson($own.'/'.$second, ['version' => 1])->assertOk()->assertJsonPath('request.state', 'cancelled')->assertJsonPath('request.version', 2);
    $third = $this->postJson($own, ['team_id' => $team?->id])->assertCreated()->json('request.id');
    $review = $teams ? '/api/v1/teams/'.$team->id.'/access-requests' : '/api/v1/users/access-requests';
    $body = ['version' => 1, 'decision' => 'reject', 'reason' => 'Synthetic review boundary'];
    $this->actingAs($manager, 'web')->withSession(admissionSession($manager));
    $this->postJson($review.'/'.$first.'/review', $body)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp + 60]);
    $this->postJson($review.'/'.$first.'/review', $body)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp - 300]);
    $this->postJson($review.'/'.$first.'/review', $body)->assertStatus(423);
    $this->assertDatabaseHas('access_requests', ['id' => $first, 'state' => 'pending', 'version' => 1]);
    $this->withSession(admissionSession($manager, true));
    $this->postJson($review.'/'.$first.'/review', [...$body, 'version' => 2])->assertConflict();
    $this->postJson($review.'/'.$first.'/review', $body)->assertOk()->assertJsonPath('request.state', 'rejected');
    $this->postJson($review.'/'.$third.'/review', $body)->assertStatus(423);
    $this->assertDatabaseHas('access_requests', ['id' => $third, 'state' => 'pending']);
});

it('keeps admission form validation before mutation proof and preserves invalid route rejection', function (): void {
    $id = (string) Str::uuid7();
    $this->postJson('/api/v1/access/request', ['team_id' => 'not-a-uuid'])->assertUnauthorized();
    $actor = admissionUser([PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($actor, 'web')->withSession(admissionSession($actor));
    $this->postJson('/api/v1/access/request', ['team_id' => 'not-a-uuid'])->assertUnprocessable()->assertJsonValidationErrors('team_id');
    $this->postJson('/api/v1/access/request', [])->assertForbidden();
    $this->getJson('/api/v1/users/access-requests?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
    $this->postJson('/api/v1/users/access-requests/'.$id.'/review', ['version' => '1', 'decision' => 'approve'])->assertUnprocessable()->assertJsonValidationErrors(['version', 'role_id', 'role_version']);
    $this->postJson('/api/v1/users/access-requests/not-a-uuid/review', [])->assertNotFound();
    expect(DB::table('access_requests')->count())->toBe(0);
});
