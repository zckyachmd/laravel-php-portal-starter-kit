<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamMembershipService;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function teamApiActor(array $grants = []): User
{
    $user = User::factory()->create();
    foreach ([PortalSession::ENTRY_PERMISSION, ...$grants] as $grant) {
        $user->givePermissionTo(Permission::findOrCreate($grant, 'web'));
    }

    return $user;
}

function teamFixture(User $admin, string $name = 'Operations'): Team
{
    $admin->givePermissionTo(Permission::findOrCreate(PortalSession::ENTRY_PERMISSION, 'web'));
    $team = Team::create(['name' => $name, 'description' => 'Test workspace'])->refresh();
    TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $admin->getKey(), 'active' => true, 'team_admin' => true]);

    return $team;
}

function teamRoleFixture(Team $team, string $name = 'Viewer', array $keys = ['team.members.view']): TeamRole
{
    $role = TeamRole::create(['team_id' => $team->getKey(), 'name' => $name])->refresh();
    foreach ($keys as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'permission_key' => $key]);
    }

    return $role;
}

it('gates Teams by installed mode and explicit global directory capability', function (): void {
    $actor = teamApiActor([TeamAccess::VIEW]);
    $this->getJson('/api/v1/teams')->assertUnauthorized();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $enabled = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    expect(Schema::hasTable('activity_log'))->toBeTrue();
    foreach (['team_role_permissions'] as $table) {
        expect(Schema::hasTable($table))->toBe($enabled);
    }
    expect(Schema::hasColumn('teams', 'icon'))->toBe($enabled);
    if (! $enabled) {
        $this->getJson('/api/v1/teams')->assertNotFound();
        $this->getJson('/api/v1/teams/'.Str::uuid7())->assertNotFound();

        return;
    }
    $this->getJson('/api/v1/teams')->assertOk()->assertJsonPath('counts.total', 0)->assertHeader('Cache-Control', 'no-store, private');
    $restricted = teamApiActor();
    $this->actingAs($restricted, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($restricted)]);
    $this->getJson('/api/v1/teams')->assertForbidden();
});

it('preserves team directory validation precedence and installed-mode concealment', function (): void {
    $invalid = '/api/v1/teams?page=0&sort=unknown';
    $this->getJson($invalid)->assertUnauthorized();
    $ordinary = teamApiActor();
    $this->actingAs($ordinary, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($ordinary)]);
    $enabled = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    $this->getJson($invalid)->assertStatus($enabled ? 403 : 404);

    $reader = teamApiActor([TeamAccess::VIEW]);
    $this->actingAs($reader, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($reader)]);
    if (! $enabled) {
        $this->getJson($invalid)->assertNotFound();

        return;
    }
    $this->getJson($invalid)->assertUnprocessable()->assertJsonValidationErrors(['page', 'sort']);
    $this->getJson('/api/v1/teams?search=nonexistent-directory-filter&page=999')->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('page', 1)
        ->assertJsonPath('total', 0)->assertJsonPath('items', []);
});

it('preserves member and role listing authority and staged validation', function (): void {
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::ROLES]);
    $missing = (string) Str::uuid7();
    $this->getJson('/api/v1/teams/roles?page=0&status=unknown')->assertUnauthorized();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->getJson('/api/v1/teams/roles?page=0&status=unknown')->assertNotFound();
        $this->getJson('/api/v1/teams/'.$missing.'/members?page=0&status=unknown')->assertNotFound();

        return;
    }
    $team = teamFixture(teamApiActor());
    $members = '/api/v1/teams/'.$team->getKey().'/members';
    $roles = '/api/v1/teams/'.$team->getKey().'/roles';
    foreach ([$members, $roles, '/api/v1/teams/roles'] as $url) {
        $this->getJson($url.'?page=0&status=unknown')->assertUnprocessable()
            ->assertJsonValidationErrors('page')->assertJsonMissingPath('errors.status');
        $this->getJson($url.'?page=1&status=unknown')->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson($url.'?ignored=1')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
    }
    $this->getJson('/api/v1/teams/'.$missing.'/members?page=0')->assertNotFound();
    $this->getJson('/api/v1/teams/'.$missing.'/roles?page=0')->assertNotFound();
    $ordinary = teamApiActor();
    $this->actingAs($ordinary, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($ordinary)]);
    $this->getJson('/api/v1/teams/roles?page=0&status=unknown')->assertForbidden();
    $this->getJson($members.'?page=0')->assertNotFound();
    $this->getJson($roles.'?page=0')->assertNotFound();
});

it('preserves the team update validation and fresh-proof ordering', function (): void {
    $viewer = teamApiActor([TeamAccess::VIEW]);
    $missing = (string) Str::uuid7();
    $this->patchJson('/api/v1/teams/'.$missing, ['unexpected' => true])->assertUnauthorized();
    $this->actingAs($viewer, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)]);
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->patchJson('/api/v1/teams/'.$missing, ['unexpected' => true])->assertNotFound();

        return;
    }
    $team = teamFixture(teamApiActor());
    $url = '/api/v1/teams/'.$team->getKey();
    $body = ['version' => $team->version, 'name' => 'Updated team', 'description' => ''];
    $this->patchJson($url, [...$body, 'unexpected' => true, 'version' => 0])->assertUnprocessable()->assertJsonMissingPath('errors.version');
    $this->patchJson($url, [...$body, 'version' => 0])->assertUnprocessable()->assertJsonValidationErrors('version');
    $this->patchJson($url, $body)->assertForbidden();
    $manager = teamApiActor([TeamAccess::VIEW, TeamAccess::MANAGE]);
    $this->actingAs($manager, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($manager)]);
    $this->patchJson($url, $body)->assertStatus(423);
    $this->assertDatabaseHas('teams', ['id' => $team->getKey(), 'name' => $team->name, 'version' => $team->version]);
});

it('lists all team roles only for global role managers and paginates exact team identities', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::ROLES]);
    $owner = teamApiActor();
    $team = teamFixture($owner);
    $other = teamFixture($owner, 'Quality');
    $viewer = teamRoleFixture($team);
    $different = teamRoleFixture($other, 'Viewer', ['team.audit.view']);
    $archived = teamRoleFixture($other, 'Archived Viewer');
    $archived->update(['active' => false]);
    $membership = TeamMembership::query()->where('team_id', $team->getKey())->firstOrFail();
    TeamRoleAssignment::create(['team_id' => $team->getKey(), 'team_role_id' => $viewer->getKey(), 'membership_id' => $membership->getKey()]);
    $this->actingAs($owner, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($owner)]);
    $this->getJson('/api/v1/teams/roles')->assertForbidden();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $result = $this->getJson('/api/v1/teams/roles?search=Viewer&status=active')->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('total', 2)->json('items');
    $byId = collect($result)->keyBy('id');
    expect($byId[$viewer->getKey()]['team_id'])->toBe((string) $team->getKey());
    expect($byId[$different->getKey()]['team_id'])->toBe((string) $other->getKey());
    expect($byId[$different->getKey()]['permissions'])->toBe(['team.audit.view']);
    expect($byId[$different->getKey()]['can_manage'])->toBeFalse();
    $this->getJson('/api/v1/teams/roles?status=archived&page=100')->assertOk()->assertJsonPath('page', 1)
        ->assertJsonPath('items.0.id', (string) $archived->getKey());
    foreach (range(1, 21) as $index) {
        teamRoleFixture($other, 'Paged Role '.$index);
    }
    $this->getJson('/api/v1/teams/roles?search=Paged')->assertOk()->assertJsonPath('total', 21)->assertJsonCount(20, 'items');
    $this->getJson('/api/v1/teams/roles?search=Paged&page=2')->assertOk()->assertJsonPath('page', 2)->assertJsonCount(1, 'items');
    $this->getJson('/api/v1/teams/'.$team->getKey().'/members?role_id='.$different->getKey())->assertOk()->assertJsonPath('total', 0);
    $this->getJson('/api/v1/teams/'.$team->getKey().'/members?role_id='.$viewer->getKey())
        ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('items.0.username', $owner->username)->assertJsonMissingPath('items.0.email');
    $this->getJson('/api/v1/teams/'.$other->getKey().'/members?role_id='.$viewer->getKey())->assertOk()->assertJsonPath('total', 0);
});

it('creates a team with initial verified admin and records versioned events only after fresh proof', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::MANAGE, TeamAccess::MEMBERS, TeamAccess::ADMINS, TeamAccess::AUDIT]);
    $recipient = User::factory()->create();
    $withoutCredential = User::factory()->create();
    DB::table('users')->where('id', $withoutCredential->getKey())->update(['password' => '']);
    $unverified = User::factory()->unverified()->create();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $body = ['name' => 'Quality', 'description' => 'Quality workspace', 'initial_admin_user_id' => (string) $recipient->getKey()];
    $this->postJson('/api/v1/teams', $body)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])
        ->postJson('/api/v1/teams', [...$body, 'initial_admin_user_id' => (string) $unverified->getKey()])->assertUnprocessable();
    $this->postJson('/api/v1/teams', [...$body, 'initial_admin_user_id' => (string) $withoutCredential->getKey()])->assertUnprocessable();
    $this->assertDatabaseCount('teams', 0);
    $created = $this->postJson('/api/v1/teams', $body)->assertCreated()->assertJsonPath('effective_admins', 1)->assertJsonPath('members', 1)->json();
    expect($created['version'])->toBe(2);
    $this->assertDatabaseHas('team_memberships', ['team_id' => $created['id'], 'user_id' => $recipient->getKey(), 'team_admin' => true, 'active' => true]);
    expect(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(1);
    $this->patchJson('/api/v1/teams/'.$created['id'], ['version' => 2, 'name' => 'Quality Assurance', 'description' => ''])->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->patchJson('/api/v1/teams/'.$created['id'], ['version' => 1, 'name' => 'Stale', 'description' => ''])->assertConflict();
    $this->patchJson('/api/v1/teams/'.$created['id'], ['version' => 2, 'name' => 'Quality Assurance', 'description' => ''])->assertOk()->assertJsonPath('version', 3);
    expect(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(2);
    $this->getJson('/api/v1/teams/'.$created['id'].'/audit')->assertOk()->assertJsonPath('items.0.action', 'team.updated');
});

it('stores only bundled team icons with existing proof, version, scope and audit rules', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::MANAGE, TeamAccess::MEMBERS, TeamAccess::ADMINS, TeamAccess::ROLES, TeamAccess::AUDIT]);
    $recipient = User::factory()->create();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $body = ['name' => 'Icon team', 'description' => '', 'initial_admin_user_id' => (string) $recipient->getKey(), 'icon' => 'lucide:book'];
    $this->postJson('/api/v1/teams', $body)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    foreach (['https://example.test/icon.svg', '<svg/>', 'lucide:missing-icon', 'book'] as $invalid) {
        $this->postJson('/api/v1/teams', [...$body, 'icon' => $invalid])->assertUnprocessable()->assertJsonValidationErrors('icon');
    }
    $created = $this->postJson('/api/v1/teams', $body)->assertCreated()->assertJsonPath('icon', 'lucide:book')->json();
    $id = $created['id'];
    $url = '/api/v1/teams/'.$id;
    $version = $created['version'];
    $this->getJson('/api/v1/teams')->assertOk()->assertJsonPath('items.0.icon', 'lucide:book');
    $this->getJson($url)->assertOk()->assertJsonPath('icon', 'lucide:book');
    teamRoleFixture(Team::findOrFail($id));
    $this->getJson('/api/v1/teams/roles')->assertOk()->assertJsonPath('items.0.team_icon', 'lucide:book');
    $this->actingAs($recipient, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($recipient)]);
    $this->getJson('/api/v1/workspace')->assertOk()->assertJsonPath('teams.0.icon', 'lucide:book');
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $patch = ['version' => $version, 'name' => 'Renamed icon team', 'description' => ''];
    $this->patchJson($url, [...$patch, 'icon' => 'lucide:settings'])->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson($url, [...$patch, 'version' => $version - 1, 'icon' => 'lucide:settings'])->assertConflict();
    $this->patchJson($url, [...$patch, 'icon' => 'lucide:missing-icon'])->assertUnprocessable();
    $this->patchJson($url, $patch)->assertOk()->assertJsonPath('icon', 'lucide:book')->assertJsonPath('version', ++$version);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->patchJson($url, [...$patch, 'version' => $version, 'icon' => 'lucide:settings'])->assertOk()->assertJsonPath('icon', 'lucide:settings')->assertJsonPath('version', ++$version);
    $event = DB::table('activity_log')->where('log_name', 'team')->where('scope_team_id', $id)->where('event', 'team.updated')->orderByDesc('revision')->first();
    $details = json_decode($event->attribute_changes, true, flags: JSON_THROW_ON_ERROR);
    expect($details['team.icon'])->toBe(['before' => 'lucide:book', 'after' => 'lucide:settings']);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->patchJson($url, [...$patch, 'version' => $version, 'icon' => null])->assertOk()->assertJsonPath('icon', null)->assertJsonPath('version', ++$version);
    $this->assertDatabaseHas('teams', ['id' => $id, 'icon' => null, 'version' => $version]);
});

it('denies icon changes to a team viewer even with fresh confirmation', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $team = teamFixture(teamApiActor());
    $restricted = teamApiActor([TeamAccess::VIEW]);
    $this->actingAs($restricted, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($restricted), 'auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson('/api/v1/teams/'.$team->id, ['version' => $team->version, 'name' => $team->name, 'description' => $team->description, 'icon' => 'lucide:book'])->assertForbidden();
    $this->assertDatabaseHas('teams', ['id' => $team->id, 'icon' => null, 'version' => $team->version]);
});

it('keeps exact scoped own-team rights and global-only directory/role definitions separate', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $admin = teamApiActor();
    $other = User::factory()->create();
    $team = teamFixture($admin);
    $otherTeam = teamFixture($other, 'Quality');
    $candidate = User::factory()->create();
    $role = teamRoleFixture($team);
    $otherRole = teamRoleFixture($otherTeam);
    $auditRole = teamRoleFixture($team, 'Auditor', ['team.audit.view']);
    $this->actingAs($admin, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($admin)]);
    $url = '/api/v1/teams/'.$team->getKey();
    $this->getJson('/api/v1/teams')->assertForbidden();
    $this->getJson($url)->assertOk()->assertJsonPath('capabilities.manage_members', true)->assertJsonPath('capabilities.manage_roles', false)->assertJsonPath('capabilities.manage_admins', false)->assertJsonPath('capabilities.view_audit', false);
    $this->getJson('/api/v1/teams/'.$otherTeam->getKey())->assertNotFound();
    $this->getJson($url.'/candidates')->assertOk()->assertJsonPath('total', 0);
    $this->getJson($url.'/candidates?search='.$candidate->username)->assertOk()->assertJsonPath('total', 1);
    $this->getJson($url.'/audit')->assertForbidden();
    $this->getJson($url.'/roles')->assertForbidden();
    $this->getJson($url.'/role-options')->assertOk()->assertJsonMissingPath('permission_catalog')->assertJsonMissingPath('items.0.permissions')->assertJsonPath('items.0.can_assign', false)->assertJsonPath('items.1.can_assign', true);
    $this->getJson($url.'/members')->assertOk()->assertJsonPath('items.0.can_reset_email', false)->assertJsonMissingPath('items.0.has_local_password')->assertJsonMissingPath('items.0.password');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/roles', ['version' => 1, 'name' => 'Forbidden', 'description' => '', 'permissions' => ['team.members.view']])->assertForbidden();
    $base = ['version' => 1, 'user_id' => (string) $candidate->getKey(), 'role_ids' => [(string) $role->getKey()]];
    $this->postJson($url.'/members', [...$base, 'role_ids' => [(string) $otherRole->getKey()]])->assertUnprocessable();
    $this->postJson($url.'/members', [...$base, 'role_ids' => [(string) $auditRole->getKey()]])->assertForbidden();
    $this->postJson($url.'/members', [...$base, 'team_admin' => true])->assertForbidden();
    $this->postJson($url.'/members', $base)->assertOk()->assertJsonPath('version', 2);
    $this->assertDatabaseHas('team_memberships', ['team_id' => $team->getKey(), 'user_id' => $candidate->getKey(), 'team_admin' => false, 'active' => true]);
    expect(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(1);
    expect($candidate->fresh()->getAllPermissions())->toBeEmpty();
});

it('protects the last effective admin and archived team restoration, preserving other team grants', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::MANAGE, TeamAccess::MEMBERS, TeamAccess::ADMINS, TeamAccess::AUDIT]);
    $sole = User::factory()->create();
    $team = teamFixture($sole);
    $other = teamFixture($sole, 'Quality');
    $member = TeamMembership::query()->where('team_id', $team->getKey())->firstOrFail();
    $role = teamRoleFixture($team);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $url = '/api/v1/teams/'.$team->getKey();
    $this->patchJson($url.'/members/'.$member->getKey(), ['version' => 1, 'role_ids' => [(string) $role->getKey()], 'team_admin' => false])->assertConflict();
    $this->postJson($url.'/members/'.$member->getKey().'/remove', ['version' => 1, 'reason' => 'Change'])->assertConflict();
    expect(fn () => DB::transaction(function () use ($sole): void {
        AccessMutationLock::acquire();
        app(TeamMembershipService::class)->assertCanDeactivateUserLocked($sole);
    }))->toThrow(HttpException::class);
    $this->postJson($url.'/archive', ['version' => 1, 'reason' => 'Retire workspace'])->assertOk()->assertJsonPath('active', false)->assertJsonPath('members', null);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/members', ['version' => 2, 'user_id' => (string) $actor->getKey(), 'role_ids' => [(string) $role->getKey()]])->assertForbidden();
    $this->postJson($url.'/restore', ['version' => 2, 'reason' => 'Resume workspace'])->assertOk()->assertJsonPath('active', true);
    $this->assertDatabaseHas('team_memberships', ['team_id' => $other->getKey(), 'user_id' => $sole->getKey(), 'team_admin' => true, 'active' => true]);
});

it('preserves role mutation validation, proof and version ordering', function (): void {
    $viewer = teamApiActor([TeamAccess::VIEW]);
    $missing = (string) Str::uuid7();
    $this->postJson('/api/v1/teams/'.$missing.'/roles', ['unexpected' => true])->assertUnauthorized();
    $this->actingAs($viewer, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)]);
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->postJson('/api/v1/teams/'.$missing.'/roles', ['unexpected' => true])->assertNotFound();

        return;
    }
    $team = teamFixture(teamApiActor());
    $foreignTeam = teamFixture(teamApiActor(), 'Foreign team');
    $role = teamRoleFixture($team);
    $foreign = teamRoleFixture($foreignTeam);
    $url = '/api/v1/teams/'.$team->getKey().'/roles';
    $body = ['version' => $team->version, 'name' => 'Revised role', 'description' => null, 'permissions' => ['team.members.view']];
    $state = ['version' => $team->version, 'reason' => 'Retire role'];
    $this->postJson($url, [...$body, 'version' => 0, 'unexpected' => true])->assertUnprocessable()->assertJsonMissingPath('errors.version');
    $this->patchJson($url.'/'.$role->getKey(), [...$body, 'permissions' => ['team.members.view', 'team.members.view']])
        ->assertUnprocessable()->assertJsonValidationErrors(['permissions.0', 'permissions.1']);
    $this->postJson($url.'/'.$role->getKey().'/archive', [...$state, 'reason' => ' '])->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->postJson($url, $body)->assertForbidden();
    $this->patchJson($url.'/'.$role->getKey(), $body)->assertForbidden();

    $manager = teamApiActor([TeamAccess::VIEW, TeamAccess::ROLES, TeamAccess::MEMBERS]);
    $this->actingAs($manager, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($manager)]);
    $this->patchJson($url.'/'.$foreign->getKey(), $body)->assertStatus(423);
    $this->postJson($url.'/'.$role->getKey().'/archive', $state)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson($url.'/'.$foreign->getKey(), [...$body, 'version' => $team->version + 1])->assertConflict();
    $this->patchJson($url.'/'.$foreign->getKey(), $body)->assertNotFound();
    $this->postJson($url, [...$body, 'name' => ' viewer '])->assertUnprocessable()->assertJsonValidationErrors('name');
    expect(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(0);
    $this->patchJson($url.'/'.$role->getKey(), $body)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
        ->assertJsonPath('version', $team->version + 1);
    $this->assertDatabaseHas('team_roles', ['id' => $role->getKey(), 'name' => 'Revised role', 'description' => '', 'version' => 2, 'definition_version' => 2]);
    expect(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(1);
    $this->postJson($url.'/'.$role->getKey().'/archive', [...$state, 'version' => $team->version + 1])->assertStatus(423);
    $this->assertDatabaseHas('team_roles', ['id' => $role->getKey(), 'active' => true]);
});

it('archives role grants atomically and restores only the role definition while preserving the admin flag', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::ROLES, TeamAccess::MEMBERS, TeamAccess::ADMINS, TeamAccess::AUDIT]);
    $team = teamFixture(User::factory()->create());
    $recipient = User::factory()->create();
    $url = '/api/v1/teams/'.$team->getKey();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson($url.'/roles', ['version' => 1, 'name' => 'Invalid', 'description' => '', 'permissions' => ['admin.console.enter']])->assertUnprocessable();
    $this->postJson($url.'/roles', ['version' => 1, 'name' => 'Activity', 'description' => '', 'permissions' => ['team.activity.view']])->assertForbidden();
    $this->postJson($url.'/roles', ['version' => 1, 'name' => 'Viewer', 'description' => '', 'permissions' => ['team.members.view']])->assertOk()->assertJsonPath('version', 2);
    $role = TeamRole::query()->where('team_id', $team->getKey())->firstOrFail();
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/members', ['version' => 2, 'user_id' => (string) $recipient->getKey(), 'role_ids' => [(string) $role->getKey()]])->assertOk()->assertJsonPath('version', 3);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/roles/'.$role->getKey().'/archive', ['version' => 3, 'reason' => 'Retire access'])->assertConflict();
    $this->assertDatabaseCount('team_role_assignments', 1);
    $fallback = teamRoleFixture($team, 'Other Viewer');
    $membership = TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $recipient->getKey())->firstOrFail();
    $this->patchJson($url.'/members/'.$membership->getKey(), ['version' => 3, 'role_ids' => [(string) $role->getKey(), (string) $fallback->getKey()]])->assertOk()->assertJsonPath('version', 4);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/roles/'.$role->getKey().'/archive', ['version' => 4, 'reason' => 'Retire access'])->assertOk()->assertJsonPath('version', 5);
    $this->assertDatabaseCount('team_role_assignments', 1);
    $this->assertDatabaseMissing('team_role_assignments', ['team_role_id' => $role->getKey()]);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/roles/'.$role->getKey().'/restore', ['version' => 5, 'reason' => 'Restore definition'])->assertOk()->assertJsonPath('version', 6);
    expect($role->fresh()->version)->toBe(3);
    expect($role->fresh()->definition_version)->toBe(3);
    $this->assertDatabaseCount('team_role_assignments', 1);
    $this->assertDatabaseMissing('team_role_assignments', ['team_role_id' => $role->getKey()]);
    $this->assertDatabaseCount('team_role_permissions', 2);
    expect(DB::table('activity_log')->where('log_name', 'team')->count())->toBe(5);
    $this->getJson($url.'/roles')->assertOk()->assertJsonPath('items.0.can_assign', true);
});

it('sorts bounded directory by real members, effective admins and creation date with archived null counts last', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW]);
    $a = teamFixture(User::factory()->create(), 'Beta');
    $b = teamFixture(User::factory()->create(), 'Alpha');
    $c = teamFixture(User::factory()->create(), 'Archived');
    TeamMembership::create(['team_id' => $b->getKey(), 'user_id' => teamApiActor()->getKey(), 'team_admin' => true]);
    $inactive = User::factory()->create();
    DB::table('users')->where('id', $inactive->getKey())->update(['deactivated_at' => now()]);
    TeamMembership::create(['team_id' => $a->getKey(), 'user_id' => $inactive->getKey(), 'team_admin' => true]);
    $c->update(['active' => false]);
    DB::table('teams')->where('id', $a->getKey())->update(['created_at' => now()->subDay()]);
    DB::table('teams')->where('id', $b->getKey())->update(['created_at' => now()->subDays(2)]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $uri = '/api/v1/teams';
    $this->getJson($uri.'?sort=members&direction=desc')->assertOk()
        ->assertJsonPath('items.0.name', 'Alpha')->assertJsonPath('items.0.effective_admins', 2)
        ->assertJsonPath('items.1.name', 'Beta')->assertJsonPath('items.1.members', 1)
        ->assertJsonPath('items.2.name', 'Archived')->assertJsonPath('items.2.members', null)
        ->assertJsonPath('counts.active', 2)->assertJsonPath('counts.archived', 1);
    $this->getJson($uri.'?sort=effective_admins&direction=asc')->assertOk()
        ->assertJsonPath('items.0.name', 'Beta')->assertJsonPath('items.1.name', 'Alpha')->assertJsonPath('items.2.name', 'Archived');
    $this->getJson($uri.'?sort=created&direction=asc&status=active')->assertOk()->assertJsonPath('items.0.name', 'Alpha')->assertJsonPath('total', 2);
    $this->getJson($uri.'?search=%25')->assertOk()->assertJsonPath('total', 0)->assertJsonPath('counts.total', 3);
    $this->getJson($uri.'?sort=not-a-column')->assertUnprocessable();
});

it('clamps the filtered directory and active member page after archive or removal', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::MANAGE, TeamAccess::MEMBERS, TeamAccess::ADMINS]);
    $actor->update(['name' => 'Admin First']);
    $teams = [];
    for ($index = 0; $index < 21; $index++) {
        $teams[] = teamFixture($actor, sprintf('Paged Team %02d', $index));
    }
    $otherTeam = teamFixture($actor, 'Outside Filter');
    $team = $teams[0];
    $member = null;
    for ($index = 1; $index <= 20; $index++) {
        $user = User::factory()->create(['name' => sprintf('Member %02d', $index)]);
        $member = TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $user->getKey(), 'active' => true, 'team_admin' => false]);
    }
    $unrelated = User::factory()->create(['name' => 'Unrelated Member']);
    TeamMembership::create(['team_id' => $otherTeam->getKey(), 'user_id' => $unrelated->getKey(), 'active' => true, 'team_admin' => false]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);

    $directory = '/api/v1/teams?search=Paged&status=active&sort=name&direction=asc&page=2';
    $this->getJson($directory)->assertOk()->assertJsonPath('page', 2)->assertJsonPath('total', 21)
        ->assertJsonCount(1, 'items')->assertJsonPath('items.0.name', 'Paged Team 20');
    $this->postJson('/api/v1/teams/'.$teams[20]->getKey().'/archive', ['version' => 1, 'reason' => 'Retire workspace'])->assertOk();
    $this->getJson($directory)->assertOk()->assertJsonPath('page', 1)->assertJsonPath('total', 20)
        ->assertJsonPath('counts.total', 22)->assertJsonPath('counts.active', 21)->assertJsonPath('counts.archived', 1)
        ->assertJsonCount(20, 'items')->assertJsonPath('items.0.name', 'Paged Team 00')->assertJsonPath('items.19.name', 'Paged Team 19');
    $this->getJson('/api/v1/teams?search=no-match&page=99')->assertOk()->assertJsonPath('page', 1)->assertJsonPath('total', 0)->assertJsonCount(0, 'items');

    $members = '/api/v1/teams/'.$team->getKey().'/members?status=active&page=2';
    $this->getJson($members)->assertOk()->assertJsonPath('page', 2)->assertJsonPath('total', 21)
        ->assertJsonCount(1, 'items')->assertJsonPath('items.0.name', 'Member 20');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])
        ->postJson('/api/v1/teams/'.$team->getKey().'/members/'.$member->getKey().'/remove', ['version' => 1, 'reason' => 'End membership'])->assertOk();
    $this->getJson($members)->assertOk()->assertJsonPath('page', 1)->assertJsonPath('total', 20)
        ->assertJsonCount(20, 'items')->assertJsonPath('items.0.name', 'Admin First')->assertJsonPath('items.19.name', 'Member 19');
    $this->getJson('/api/v1/teams/'.$team->getKey().'/members?status=active&search=Unrelated&page=99')->assertOk()
        ->assertJsonPath('page', 1)->assertJsonPath('total', 0)->assertJsonCount(0, 'items');
});

it('never grants inactive accounts, exposes only delegated roles, and advances recipient access revision', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::MEMBERS]);
    $team = teamFixture(User::factory()->create());
    $viewer = teamRoleFixture($team);
    teamRoleFixture($team, 'Auditor', ['team.audit.view']);
    $target = User::factory()->create();
    $inactive = User::factory()->create();
    DB::table('users')->where('id', $inactive->getKey())->update(['deactivated_at' => now()]);
    $url = '/api/v1/teams/'.$team->getKey();
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $this->getJson($url.'/roles')->assertForbidden();
    $this->getJson($url.'/role-options')->assertOk()->assertJsonMissingPath('permission_catalog')->assertJsonMissingPath('items.0.permissions')->assertJsonPath('items.0.name', 'Auditor')->assertJsonPath('items.0.can_assign', false)->assertJsonPath('items.1.can_assign', true);
    $this->getJson($url.'/candidates?search='.$inactive->username)->assertOk()->assertJsonPath('total', 0);
    $body = ['version' => 1, 'user_id' => (string) $inactive->getKey(), 'role_ids' => [(string) $viewer->getKey()]];
    $this->postJson($url.'/members', $body)->assertUnprocessable();
    $this->postJson($url.'/members', [...$body, 'user_id' => (string) $target->getKey()])->assertOk();
    expect((int) $target->fresh()->getAttribute('access_revision'))->toBe(2);
    $member = TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $target->getKey())->firstOrFail();
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/members/'.$member->getKey().'/remove', ['version' => 2, 'reason' => 'Remove access'])->assertOk();
    expect((int) $target->fresh()->getAttribute('access_revision'))->toBe(3);
    $this->assertDatabaseCount('team_role_assignments', 0);
    $this->assertDatabaseHas('team_memberships', ['id' => $member->getKey(), 'active' => false]);
});

it('preserves a verified effective Team administrator independently of App Console entry and rejects loss of the final usable Team administrator', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $sole = teamApiActor();
    $team = teamFixture($sole);
    $ineligible = User::factory()->unverified()->create();
    TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $ineligible->getKey(), 'team_admin' => true]);
    $service = app(TeamMembershipService::class);
    expect($service->effectiveAdminCount($team))->toBe(1);
    DB::transaction(function () use ($sole, $service): void {
        AccessMutationLock::acquire();
        $sole->revokePermissionTo(PortalSession::ENTRY_PERMISSION);
        $service->assertTeamAdminsAfterEntryLossLocked([(string) $sole->getKey()]);
    });
    expect($service->effectiveAdminCount($team))->toBe(1);
    expect($sole->fresh()->hasPermissionTo(PortalSession::ENTRY_PERMISSION))->toBeFalse();
    $this->actingAs($sole->fresh(), 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($sole->fresh())]);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/workspace/'.$team->getKey())->assertOk()->assertJsonPath('effective_admins', 1);
    expect(fn () => DB::transaction(function () use ($sole, $service): void {
        AccessMutationLock::acquire();
        $service->assertCanDeactivateUserLocked($sole->fresh());
    }))->toThrow(HttpException::class);
});

it('supersedes only the exact pending team request on direct assignment without marking it approved', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::MEMBERS]);
    $target = teamApiActor();
    $otherTarget = teamApiActor();
    $team = teamFixture(User::factory()->create());
    $otherTeam = teamFixture(User::factory()->create(), 'Other');
    $role = teamRoleFixture($team);
    $request = (string) Str::uuid7();
    $otherRequest = (string) Str::uuid7();
    foreach ([[$request, $target, $team], [$otherRequest, $otherTarget, $otherTeam]] as [$id, $user, $workspace]) {
        DB::table('access_requests')->insert(['id' => $id, 'user_id' => $user->getKey(), 'pending_user_id' => $user->getKey(),
            'scope' => 'team', 'team_id' => $workspace->getKey(), 'state' => 'pending', 'version' => 1, 'created_at' => now(), 'updated_at' => now()]);
    }
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson('/api/v1/teams/'.$team->getKey().'/members', ['version' => 1, 'user_id' => (string) $target->getKey(), 'role_ids' => [(string) $role->getKey()]])->assertOk();
    $this->assertDatabaseHas('access_requests', ['id' => $request, 'state' => 'superseded', 'pending_user_id' => null, 'team_role_id' => null, 'version' => 2]);
    $this->assertDatabaseHas('access_requests', ['id' => $otherRequest, 'state' => 'pending', 'pending_user_id' => $otherTarget->getKey(), 'version' => 1]);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'request', 'target_ref' => $request, 'event' => 'superseded']);
    expect((int) $target->fresh()->getAttribute('access_revision'))->toBe(2);
});

it('rejects new grants to inactive memberships and refuses to restore an invalid historical ordinary membership', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = teamApiActor([TeamAccess::VIEW, TeamAccess::MANAGE, TeamAccess::MEMBERS]);
    $team = teamFixture(User::factory()->create());
    $target = User::factory()->create();
    $membership = TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $target->getKey(), 'active' => true, 'team_admin' => false]);
    $role = teamRoleFixture($team);
    DB::table('users')->where('id', $target->getKey())->update(['deactivated_at' => now()]);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp]);
    $url = '/api/v1/teams/'.$team->getKey();
    $this->patchJson($url.'/members/'.$membership->getKey(), ['version' => 1, 'role_ids' => [(string) $role->getKey()]])->assertUnprocessable();
    $this->assertDatabaseCount('team_role_assignments', 0);
    // A legacy roleless ordinary membership is not silently repaired on restore.
    $this->postJson($url.'/archive', ['version' => 1, 'reason' => 'Retire unsafe historical team'])->assertOk();
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($url.'/restore', ['version' => 2, 'reason' => 'Restore old grants'])->assertConflict();
    $this->assertDatabaseHas('teams', ['id' => $team->getKey(), 'active' => false, 'version' => 2]);
    $this->assertDatabaseHas('team_memberships', ['id' => $membership->getKey(), 'active' => true]);
});

it('restricts role definitions to App Console role managers and filters exact team definitions', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $team = teamFixture(User::factory()->create());
    $other = teamFixture(User::factory()->create(), 'Other fixture');
    $active = teamRoleFixture($team, 'Active viewer');
    $archived = teamRoleFixture($team, 'Archived viewer');
    $archived->update(['active' => false]);
    $foreign = teamRoleFixture($other, 'Active foreign');
    $path = '/api/v1/teams/'.$team->id;
    $viewer = teamApiActor([TeamAccess::VIEW]);
    $this->actingAs($viewer, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)]);
    $this->getJson($path)->assertOk()->assertJsonPath('capabilities.view_roles', false);
    $this->getJson($path.'/roles')->assertForbidden();
    $this->getJson($path.'/roles/'.$active->id)->assertForbidden();
    $this->getJson($path.'/role-options')->assertOk()->assertJsonPath('items.0.can_assign', false)->assertJsonMissingPath('items.0.permissions');
    $manager = teamApiActor([TeamAccess::VIEW, TeamAccess::ROLES]);
    $this->actingAs($manager, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($manager)]);
    $this->getJson($path)->assertOk()->assertJsonPath('capabilities.view_roles', true);
    $this->getJson($path.'/roles?search=viewer&status=active&page=99')->assertOk()->assertJsonPath('page', 1)->assertJsonPath('total', 1)->assertJsonPath('items.0.id', $active->id)->assertJsonStructure(['permission_catalog']);
    $this->getJson($path.'/roles?status=archived')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('items.0.id', $archived->id);
    $this->getJson($path.'/roles?status=all&search=foreign')->assertOk()->assertJsonPath('total', 0);
    $this->getJson($path.'/roles?status=unknown')->assertUnprocessable();
    $this->getJson($path.'/roles?sort=name&direction=desc')->assertOk()->assertJsonPath('items.0.id', $archived->id);
    $this->getJson($path.'/roles/'.$active->id)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('team_id', $team->id)->assertJsonPath('team_version', $team->version)->assertJsonPath('role.id', $active->id)->assertJsonStructure(['permission_catalog']);
    $this->getJson($path.'/roles/'.$archived->id)->assertOk()->assertJsonPath('role.active', false);
    $this->getJson($path.'/roles/'.$foreign->id)->assertNotFound();
    $this->getJson($path.'/role-options')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('items.0.can_assign', false)->assertJsonMissingPath('items.0.permissions');
    $team->update(['active' => false]);
    $this->getJson($path)->assertOk()->assertJsonPath('capabilities.view_roles', true)->assertJsonPath('capabilities.manage_roles', false);
    $this->getJson($path.'/roles')->assertOk()->assertJsonCount(0, 'permission_catalog');
    $this->getJson($path.'/roles/'.$active->id)->assertOk()->assertJsonCount(0, 'permission_catalog')->assertJsonPath('role.members', null);
});

it('preserves private team history projections and scope before pagination validation', function (): void {
    $missing = (string) Str::uuid7();
    $appUri = '/api/v1/teams/'.$missing.'/activity?page=0';
    $this->getJson($appUri)->assertUnauthorized();

    $unprivileged = teamApiActor([TeamAccess::VIEW]);
    $this->actingAs($unprivileged, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($unprivileged)]);
    $enabled = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace;
    $this->getJson($appUri)->assertStatus($enabled ? 403 : 404);
    if (! $enabled) {
        $this->getJson('/api/v1/workspace/'.$missing.'/audit?page=0')->assertNotFound();

        return;
    }

    $manager = teamApiActor();
    $team = teamFixture($manager, 'History scope');
    $other = teamFixture($manager, 'Other history');
    $newer = (string) Str::uuid7();
    $older = (string) Str::uuid7();
    $foreign = (string) Str::uuid7();
    foreach ([[$team, $older, 2], [$team, $newer, 3], [$other, $foreign, 7]] as [$scope, $id, $version]) {
        DB::table('activity_log')->insert([
            'id' => $id, 'log_name' => 'team', 'event' => 'team.updated', 'description' => 'Team updated',
            'module' => 'teams', 'target_type' => 'team', 'target_ref' => 'fixture-private-target',
            'scope_team_id' => $scope->getKey(), 'actor_kind' => 'account', 'causer_type' => User::class,
            'causer_id' => $manager->getKey(), 'revision' => $version, 'outcome' => 'succeeded',
            'activity_visible' => true, 'audit_visible' => true, 'attribute_changes' => '{}', 'properties' => '{}',
            'created_at' => '2026-12-20 12:00:00', 'updated_at' => '2026-12-20 12:00:00',
        ]);
    }
    $expected = [
        'items' => [
            ['id' => $newer, 'action' => 'team.updated', 'version' => 3, 'created_at' => '2026-12-20T12:00:00+00:00'],
            ['id' => $older, 'action' => 'team.updated', 'version' => 2, 'created_at' => '2026-12-20T12:00:00+00:00'],
        ],
        'total' => 2, 'page' => 1, 'per_page' => 20,
    ];
    $base = '/api/v1/teams/'.$team->getKey();
    $consoleReader = teamApiActor([TeamAccess::VIEW, TeamAccess::ACTIVITY]);
    $this->actingAs($consoleReader, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($consoleReader)]);
    $this->getJson($appUri)->assertNotFound();
    $this->getJson($base.'/activity?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
    $this->getJson($base.'/audit?page=0')->assertForbidden();
    $this->getJson($base.'/activity')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson($expected);
    $this->getJson($base.'/activity?page=999')->assertOk()->assertExactJson(['items' => [], 'total' => 2, 'page' => 999, 'per_page' => 20]);

    $member = teamApiActor();
    $role = teamRoleFixture($team, 'History reader', ['team.activity.view', 'team.audit.view']);
    $membership = TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $member->getKey(), 'active' => true, 'team_admin' => false]);
    TeamRoleAssignment::create(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'membership_id' => $membership->getKey()]);
    $this->actingAs($member, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($member)]);
    $workspace = '/api/v1/workspace/'.$team->getKey();
    $this->getJson($workspace.'/activity')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson($expected);
    $this->getJson($workspace.'/audit')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson($expected);
    $this->getJson('/api/v1/workspace/'.$other->getKey().'/activity?page=0')->assertNotFound();
    $this->getJson($base.'/activity?page=0')->assertForbidden();
});

it('preserves candidate and role option lookup scope and authorization before query validation', function (): void {
    $missing = (string) Str::uuid7();
    $create = '/api/v1/teams/candidates';
    $invalid = '?search[]=invalid&page=0';
    $this->getJson($create.$invalid)->assertUnauthorized();
    $viewer = teamApiActor([TeamAccess::VIEW]);
    $this->actingAs($viewer, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)]);
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->getJson($create.$invalid)->assertNotFound();
        foreach (['candidates', 'role-options'] as $suffix) {
            $this->getJson('/api/v1/teams/'.$missing.'/'.$suffix.$invalid)->assertNotFound();
            $this->getJson('/api/v1/workspace/'.$missing.'/'.$suffix.$invalid)->assertNotFound();
        }

        return;
    }
    $manager = teamApiActor([TeamAccess::VIEW, TeamAccess::MANAGE, TeamAccess::MEMBERS, TeamAccess::ADMINS]);
    $team = teamFixture($manager, 'Lookup team');
    $foreign = teamFixture(teamApiActor(), 'Foreign lookup team');
    $target = User::factory()->create(['name' => 'Synthetic lookup candidate']);
    $role = teamRoleFixture($team, 'Synthetic lookup role');
    $teamPath = '/api/v1/teams/'.$team->getKey();
    $this->getJson($create.$invalid)->assertForbidden();
    $this->getJson($teamPath.'/candidates'.$invalid)->assertForbidden();
    $this->getJson($teamPath.'/role-options'.$invalid)->assertUnprocessable()->assertJsonValidationErrors(['search', 'page']);
    $this->getJson($teamPath.'/role-options?ignored=1')->assertOk()->assertJsonPath('items.0.can_assign', false)->assertJsonMissingPath('items.0.permissions');
    $this->actingAs($manager, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($manager)]);
    foreach ([$create, $teamPath.'/candidates', $teamPath.'/role-options'] as $path) {
        $this->getJson($path.$invalid)->assertUnprocessable()->assertJsonValidationErrors(['search', 'page']);
        $this->getJson($path.'?ignored=1')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
    }
    foreach (['candidates', 'role-options'] as $suffix) {
        $this->getJson('/api/v1/teams/'.$missing.'/'.$suffix.$invalid)->assertNotFound();
        $this->getJson('/api/v1/workspace/'.$foreign->getKey().'/'.$suffix.$invalid)->assertNotFound();
    }
    $this->getJson($create.'?search=Synthetic%20lookup%20candidate')->assertOk()->assertJsonPath('items.0.id', (string) $target->id);
    $this->getJson($teamPath.'/candidates?search=%20Synthetic%20lookup%20candidate%20')->assertOk()->assertJsonPath('items.0.id', (string) $target->id);
    $workspace = '/api/v1/workspace/'.$team->getKey();
    foreach (['candidates', 'role-options'] as $suffix) {
        $this->getJson($workspace.'/'.$suffix.$invalid)->assertUnprocessable()->assertJsonValidationErrors(['search', 'page']);
    }
    $this->getJson($workspace.'/candidates?search=Synthetic%20lookup')->assertOk()->assertJsonPath('total', 0);
    $this->getJson($workspace.'/candidates?search='.urlencode(' '.$target->username.' '))->assertOk()->assertJsonPath('items.0.id', (string) $target->id)->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson($workspace.'/role-options?search=%20Synthetic%20lookup%20role%20&page=999&ignored=1')->assertOk()->assertJsonPath('page', 1)->assertJsonPath('items.0.id', (string) $role->getKey())->assertJsonPath('items.0.can_assign', true)->assertJsonMissingPath('items.0.permissions');
});
