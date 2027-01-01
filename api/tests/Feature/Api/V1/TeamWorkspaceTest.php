<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Teams\TeamAccess;
use App\Support\Installation\ProductProfile;
use App\Support\PortalUrl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function workspaceAccount(array $permissions = []): User
{
    $user = User::factory()->create();
    if ($permissions !== []) {
        $user->givePermissionTo($permissions);
    }

    return $user;
}

function workspaceTeam(string $name, bool $open = false, bool $active = true): Team
{
    return Team::create(['name' => $name, 'description' => '', 'active' => $active, 'access_requests_open' => $open])->refresh();
}

function workspaceRole(Team $team, string $name, array $permissions = ['team.members.view']): TeamRole
{
    $role = TeamRole::create(['team_id' => $team->getKey(), 'name' => $name, 'active' => true])->refresh();
    foreach ($permissions as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'permission_key' => $key]);
    }

    return $role;
}

function workspaceMembership(Team $team, User $user, bool $admin = false, array $roles = [], bool $active = true): TeamMembership
{
    $membership = TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $user->getKey(), 'active' => $active, 'team_admin' => $admin]);
    foreach ($roles as $role) {
        TeamRoleAssignment::create(['team_id' => $team->getKey(), 'team_role_id' => $role->getKey(), 'membership_id' => $membership->getKey()]);
    }

    return $membership;
}

function workspaceProof(User $user, bool $fresh = false): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user), 'auth.password_confirmed_at' => $fresh ? now()->timestamp : null];
}

it('has an explicit Team Workspace mode gate without widening App Console access', function (): void {
    $account = workspaceAccount();
    $this->actingAs($account, 'web')->withSession(workspaceProof($account));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'access_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/access')->assertForbidden();
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->getJson('/api/v1/workspace')->assertNotFound();
        $this->getJson('/api/v1/workspace/'.Str::uuid7())->assertNotFound();
        $this->getJson('/api/v1/access/request/targets')->assertOk()->assertExactJson(['scope' => 'app', 'teams' => []]);
    } else {
        $this->getJson('/api/v1/workspace')->assertForbidden();
        $this->getJson('/api/v1/access/request/targets')->assertOk()->assertExactJson(['scope' => 'team', 'teams' => []]);
    }
});

it('exposes the admitted console workspace list even without membership only when Teams mode is installed', function (): void {
    $console = workspaceAccount([PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($console, 'web')->withSession(workspaceProof($console));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'authenticated');
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->getJson('/api/v1/workspace')->assertNotFound();
        $this->getJson('/api/v1/teams')->assertNotFound();

        return;
    }
    $this->getJson('/api/v1/workspace')->assertOk()->assertExactJson(['teams' => []]);
    $this->getJson('/api/v1/teams')->assertForbidden();
    $team = workspaceTeam('Own team');
    workspaceMembership($team, $console, true);
    $this->getJson('/api/v1/workspace')->assertOk()->assertJsonPath('teams.0.id', $team->id)->assertJsonCount(1, 'teams');
    $this->getJson('/api/v1/teams')->assertForbidden();
});

it('admits only exact active same-team roles after security gates and denies cross-team or App Console access', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $user = workspaceAccount();
    $one = workspaceTeam('Alpha');
    $two = workspaceTeam('Beta');
    $archived = workspaceTeam('Archived', active: false);
    $private = workspaceTeam('Private');
    $read = workspaceRole($one, 'Reader');
    $history = workspaceRole($one, 'History', ['team.activity.view']);
    $other = workspaceRole($two, 'Other view');
    workspaceMembership($one, $user, roles: [$read, $history]);
    workspaceMembership($two, $user, roles: [$other], active: false);
    workspaceMembership($archived, $user, true);
    workspaceMembership($private, $user); // Legacy role-less ordinary row is not entitlement.
    $this->actingAs($user, 'web')->withSession(workspaceProof($user));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/workspace')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header())->assertJsonCount(1, 'teams')->assertJsonPath('teams.0.id', $one->id)
        ->assertJsonPath('teams.0.team_admin', false)->assertJsonCount(2, 'teams.0.roles');
    $scope = '/api/v1/workspace/'.$one->id;
    $this->getJson($scope)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header())->assertJsonPath('capabilities.view_members', true)->assertJsonPath('capabilities.view_activity', true)
        ->assertJsonPath('capabilities.view_audit', false)->assertJsonPath('capabilities.manage_roles', false);
    $this->getJson($scope.'/members')->assertOk()->assertJsonPath('items.0.effective', true)->assertJsonPath('items.0.console_access', false);
    $this->getJson($scope.'/activity')->assertOk();
    $this->getJson($scope.'/audit')->assertForbidden();
    $this->getJson($scope.'/roles')->assertNotFound();
    $this->getJson($scope.'/role-options')->assertForbidden();
    foreach ([$two, $archived, $private] as $otherTeam) {
        $this->getJson('/api/v1/workspace/'.$otherTeam->id)->assertNotFound();
    }
    $this->getJson('/api/v1/workspace/'.Str::uuid7())->assertNotFound();
    foreach (['/api/v1/teams', '/api/v1/teams/'.$one->id, '/api/v1/users', '/api/v1/roles', '/api/v1/modules', '/api/v1/settings/authentication'] as $uri) {
        $this->getJson($uri)->assertForbidden();
    }
    $this->getJson('/api/v1/account/security')->assertOk();
    $this->getJson('/api/v1/account/preferences')->assertOk();
    setForceMfaFixture(true);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'mfa_enrollment_required');
    $this->getJson($scope)->assertForbidden();
    $this->getJson('/api/v1/account/security')->assertForbidden();
    setForceMfaFixture(false);
    $read->update(['active' => false]);
    $history->update(['active' => false]);
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'access_required');
    $this->getJson('/api/v1/workspace')->assertForbidden();
});

it('keeps global App Console authority out of the explicitly selected own Team Workspace', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $actor = workspaceAccount([PortalSession::ENTRY_PERMISSION, TeamAccess::VIEW, TeamAccess::MANAGE, TeamAccess::MEMBERS, TeamAccess::ADMINS, TeamAccess::ROLES, TeamAccess::AUDIT]);
    $own = workspaceTeam('Own context');
    $other = workspaceTeam('Other private');
    workspaceMembership($own, $actor, false, [workspaceRole($own, 'Member')]);
    $this->actingAs($actor, 'web')->withSession(workspaceProof($actor));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'authenticated');
    $this->getJson('/api/v1/teams/'.$other->id)->assertOk();
    $this->getJson('/api/v1/workspace')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header())->assertJsonCount(1, 'teams')->assertJsonPath('teams.0.id', $own->id);
    $this->getJson('/api/v1/workspace/'.$own->id)->assertOk()->assertJsonPath('capabilities.manage', false)->assertJsonPath('capabilities.manage_members', false)
        ->assertJsonPath('capabilities.manage_roles', false)->assertJsonPath('capabilities.manage_admins', false)->assertJsonPath('capabilities.view_audit', false);
    $this->getJson('/api/v1/workspace/'.$other->id)->assertNotFound();
    $this->getJson('/api/v1/workspace/'.$own->id.'/candidates')->assertForbidden();
});

it('lets a scoped Team Admin manage exact membership with fresh own proof', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $admin = workspaceAccount();
    $target = workspaceAccount();
    $team = workspaceTeam('Own members');
    $foreign = workspaceTeam('Other members');
    $role = workspaceRole($team, 'Reader');
    $foreignRole = workspaceRole($foreign, 'Foreign reader');
    workspaceMembership($team, $admin, true);
    $this->actingAs($admin, 'web')->withSession(workspaceProof($admin));
    $scope = '/api/v1/workspace/'.$team->id;
    $this->getJson($scope)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header())->assertJsonPath('capabilities.manage_members', true)->assertJsonPath('capabilities.manage_roles', false)->assertJsonPath('capabilities.manage_admins', true);
    $this->getJson($scope.'/roles')->assertNotFound();
    $this->getJson($scope.'/role-options')->assertOk()->assertJsonPath('items.0.id', $role->id)->assertJsonPath('items.0.can_assign', true)->assertJsonMissingPath('items.0.permissions')->assertJsonMissingPath('permission_catalog');
    $this->getJson('/api/v1/workspace/'.$foreign->id.'/role-options')->assertNotFound();
    $this->getJson($scope.'/candidates')->assertOk()->assertJsonPath('total', 0);
    $this->getJson($scope.'/candidates?search='.substr($target->username, 0, 8))->assertOk()->assertJsonPath('total', 0);
    $this->getJson($scope.'/candidates?search='.$target->username)->assertOk()->assertJsonPath('items.0.id', (string) $target->id)->assertJsonPath('items.0.workspace_eligible', true);
    $this->getJson('/api/v1/workspace/'.$foreign->id.'/candidates?search='.$target->username)->assertNotFound();
    $body = ['version' => 1, 'user_id' => (string) $target->id, 'recipient_username' => $target->username, 'role_ids' => [$role->id]];
    $this->postJson($scope.'/members', $body)->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'wrong'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'password'])->assertCreated();
    $this->postJson($scope.'/members', [...$body, 'recipient_username' => 'wrong-user'])->assertNotFound();
    $this->postJson($scope.'/members', [...$body, 'role_ids' => [$foreignRole->id]])->assertUnprocessable();
    $this->postJson($scope.'/members', $body)->assertOk()->assertJsonPath('version', 2);
    $member = TeamMembership::query()->where('team_id', $team->id)->where('user_id', $target->id)->firstOrFail();
    expect($target->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
    $this->withSession(workspaceProof($admin, true))->postJson($scope.'/members/'.$member->id.'/remove', ['version' => 2, 'reason' => 'End membership'])->assertOk();
    $this->assertDatabaseHas('team_memberships', ['id' => $member->id, 'active' => false]);
    $this->actingAs($target, 'web')->withSession(workspaceProof($target));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'access_required');
});

it('lists only explicit active opt-in request targets and grants only the approved Team Workspace', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $target = workspaceAccount();
    $reviewer = workspaceAccount();
    $team = workspaceTeam('Open team', true);
    $private = workspaceTeam('Private team');
    $archived = workspaceTeam('Archived opt-in', true, false);
    $second = workspaceTeam('Second open', true);
    $role = workspaceRole($team, 'Reader');
    workspaceMembership($team, $reviewer, true);
    $this->actingAs($target, 'web')->withSession(workspaceProof($target));
    $this->getJson('/api/v1/access/request/targets')->assertOk()->assertJsonCount(2, 'teams')->assertJsonPath('scope', 'team')
        ->assertJsonMissing(['id' => $private->id])->assertJsonMissing(['id' => $archived->id]);
    $this->postJson('/api/v1/access/request', ['team_id' => $private->id])->assertNotFound();
    $this->postJson('/api/v1/access/request', ['team_id' => $archived->id])->assertNotFound();
    $this->postJson('/api/v1/access/request', ['team_id' => (string) Str::uuid7()])->assertNotFound();
    $id = $this->postJson('/api/v1/access/request', ['team_id' => $team->id])->assertCreated()->json('request.id');
    $this->postJson('/api/v1/access/request', ['team_id' => $second->id])->assertConflict();
    $this->getJson('/api/v1/access/request')->assertOk()->assertJsonPath('request.id', $id)->assertJsonMissingPath('request.review_reason');
    $this->actingAs($reviewer, 'web')->withSession(workspaceProof($reviewer, true));
    $scope = '/api/v1/workspace/'.$team->id.'/access-requests';
    $this->getJson($scope)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header())->assertJsonPath('data.0.id', $id);
    $this->getJson('/api/v1/workspace/'.$private->id.'/access-requests')->assertNotFound();
    $this->getJson('/api/v1/teams/'.$team->id.'/access-requests')->assertForbidden();
    $this->getJson($scope.'/'.$id.'/roles')->assertOk()->assertJsonPath('items.0.id', $role->id);
    $this->postJson($scope.'/'.$id.'/review', ['version' => 1, 'decision' => 'approve', 'role_id' => $role->id, 'role_version' => 1])->assertOk()->assertJsonPath('request.state', 'approved');
    $this->actingAs($target->fresh(), 'web')->withSession(workspaceProof($target->fresh()));
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/workspace')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header())->assertJsonCount(1, 'teams')->assertJsonPath('teams.0.id', $team->id);
    $this->getJson('/api/v1/access')->assertForbidden();
    expect($target->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
    $this->assertDatabaseHas('team_memberships', ['team_id' => $team->id, 'user_id' => $target->id, 'active' => true, 'team_admin' => false]);
    $this->assertDatabaseMissing('team_memberships', ['team_id' => $second->id, 'user_id' => $target->id]);
});

it('only global teams.manage can opt a team into requests and audits exact versioned changes', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $operator = workspaceAccount([PortalSession::ENTRY_PERMISSION, TeamAccess::VIEW, TeamAccess::MANAGE]);
    $admin = workspaceAccount();
    $team = workspaceTeam('Closed by default');
    workspaceMembership($team, $admin, true);
    $this->actingAs($admin, 'web')->withSession(workspaceProof($admin, true));
    $this->patchJson('/api/v1/teams/'.$team->id, ['version' => 1, 'name' => $team->name, 'description' => '', 'access_requests_open' => true])->assertForbidden();
    $this->patchJson('/api/v1/workspace/'.$team->id, ['version' => 1, 'name' => $team->name, 'description' => '', 'access_requests_open' => true])->assertMethodNotAllowed();
    $this->actingAs($operator, 'web')->withSession(workspaceProof($operator, true));
    $this->patchJson('/api/v1/teams/'.$team->id, ['version' => 1, 'name' => $team->name, 'description' => '', 'access_requests_open' => true])->assertOk()->assertJsonPath('version', 2)->assertJsonPath('access_requests_open', true);
    $event = DB::table('activity_log')->where('log_name', 'team')->where('scope_team_id', $team->id)->where('event', 'team.updated')->first();
    expect(json_decode($event->attribute_changes, true)['team.access_requests_open'])->toBe(['before' => 'Disabled', 'after' => 'Enabled']);
    $this->withSession(workspaceProof($operator, true))->patchJson('/api/v1/teams/'.$team->id, ['version' => 1, 'name' => $team->name, 'description' => '', 'access_requests_open' => false])->assertConflict();
    $this->assertDatabaseHas('teams', ['id' => $team->id, 'access_requests_open' => true, 'version' => 2]);
});

it('exposes existing own account self-service only to an admitted Team member', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $user = workspaceAccount();
    $other = workspaceAccount();
    $team = workspaceTeam('Account context');
    $role = workspaceRole($team, 'Reader');
    workspaceMembership($team, $user, roles: [$role]);
    $this->actingAs($user, 'web')->withSession(workspaceProof($user));
    $this->getJson('/api/v1/account/profile')->assertOk()->assertJsonPath('id', (string) $user->id);
    $this->patchJson('/api/v1/account/profile', ['name' => 'Own updated name', 'username' => $user->username, 'email' => $user->email])->assertOk()->assertJsonPath('name', 'Own updated name');
    expect($other->fresh()->name)->toBe($other->name);
    $this->patchJson('/api/v1/account/preferences', ['locale' => 'id', 'timezone' => 'Asia/Jakarta', 'appearance' => 'dark'])->assertOk()->assertJsonPath('appearance', 'dark');
    $this->patchJson('/api/v1/account/profile', ['name' => 'Own updated name', 'username' => $user->username, 'email' => 'new@example.test'])->assertStatus(423);
    $this->getJson('/api/v1/account/security')->assertOk();
    $this->getJson('/api/v1/account/notifications')->assertOk();
    $this->postJson('/api/v1/account/sessions/revoke-others')->assertStatus(423);
    $this->getJson('/api/v1/access')->assertForbidden();
    $role->update(['active' => false]);
    $this->getJson('/api/v1/account/profile')->assertForbidden();
    $this->patchJson('/api/v1/account/preferences', ['locale' => 'en', 'timezone' => 'Asia/Jakarta', 'appearance' => 'light'])->assertForbidden();
});

it('returns private no-store and nested deployment prefix headers on each workspace endpoint even if denied', function (): void {
    config(['portal.url_prefix' => '/workspace/portal']);
    $user = workspaceAccount();
    $this->actingAs($user, 'web')->withSession(workspaceProof($user));
    $team = '/api/v1/workspace/'.Str::uuid7();
    $id = (string) Str::uuid7();
    foreach ([
        ['GET', '/api/v1/workspace'], ['GET', $team], ['GET', $team.'/candidates'],
        ['GET', $team.'/members'], ['POST', $team.'/members'], ['PATCH', $team.'/members/'.$id],
        ['POST', $team.'/members/'.$id.'/remove'], ['GET', $team.'/role-options'], ['GET', $team.'/activity'],
        ['GET', $team.'/audit'], ['GET', $team.'/access-requests'], ['GET', $team.'/access-requests/'.$id.'/roles'],
        ['POST', $team.'/access-requests/'.$id.'/review'],
        ['GET', $team.'/invitations'], ['POST', $team.'/invitations'],
        ['GET', $team.'/invitations/recipients'], ['GET', $team.'/invitations/roles'],
        ['POST', $team.'/invitations/'.$id.'/rotate'], ['POST', $team.'/invitations/'.$id.'/revoke'],
    ] as [$method, $path]) {
        $this->json($method, $path)->assertStatus(ProductProfile::teamsMode() === TeamsMode::TeamWorkspace ? 403 : 404)
            ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', '/workspace/portal');
    }
});

it('filters team members by exact active role only with role visibility and correct scope', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }

    $admin = workspaceAccount();
    $member = workspaceAccount();
    $other = workspaceAccount();
    $inactive = workspaceAccount();
    $console = workspaceAccount([PortalSession::ENTRY_PERMISSION, TeamAccess::VIEW]);
    $team = workspaceTeam('Role filter target');
    $private = workspaceTeam('Private role filter');
    $role = workspaceRole($team, 'Reviewer');
    $secondRole = workspaceRole($team, 'Operator');
    $outsideRole = workspaceRole($private, 'Reviewer');
    workspaceMembership($team, $admin, true);
    workspaceMembership($team, $member, false, [$role]);
    workspaceMembership($team, $other, false, [$secondRole]);
    workspaceMembership($team, $inactive, false, [$role], false);
    workspaceMembership($private, $other, false, [$outsideRole]);

    $workspace = '/api/v1/workspace/'.$team->getKey().'/members';
    $app = '/api/v1/teams/'.$team->getKey().'/members';
    $this->actingAs($admin, 'web')->withSession(workspaceProof($admin));
    $this->getJson($workspace.'?role_id='.$role->getKey().'&status=active&page=99')->assertOk()
        ->assertJsonPath('total', 1)->assertJsonPath('page', 1)->assertJsonPath('items.0.user_id', (string) $member->getKey());
    $this->getJson($workspace.'?role_id='.$role->getKey().'&status=inactive')->assertOk()
        ->assertJsonPath('total', 1)->assertJsonPath('items.0.user_id', (string) $inactive->getKey());
    $this->getJson($workspace.'?role_id='.$outsideRole->getKey())->assertOk()->assertJsonPath('total', 0)->assertJsonCount(0, 'items');
    $this->getJson($workspace.'?role_id=not-uuid')->assertUnprocessable();
    $this->getJson($app.'?role_id='.$role->getKey())->assertForbidden();
    $this->getJson('/api/v1/workspace/'.$private->getKey().'/members?role_id='.$outsideRole->getKey())->assertNotFound();

    $this->actingAs($member, 'web')->withSession(workspaceProof($member));
    $this->getJson($workspace)->assertOk();
    $this->getJson($workspace.'?role_id='.$role->getKey())->assertForbidden();

    $this->actingAs($console, 'web')->withSession(workspaceProof($console));
    $this->getJson($app.'?role_id='.$role->getKey().'&status=active')->assertOk()->assertJsonPath('total', 1);
    $this->getJson($app.'?role_id='.$outsideRole->getKey())->assertOk()->assertJsonPath('total', 0);
    $role->update(['active' => false]);
    $this->getJson($app.'?role_id='.$role->getKey())->assertOk()->assertJsonPath('total', 0);
});

it('revalidates exact team member inspector scope without exposing global account or session fields', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $team = workspaceTeam('Inspector team');
    $other = workspaceTeam('Other inspector team');
    $viewer = workspaceAccount([PortalSession::ENTRY_PERMISSION, 'teams.view']);
    $unprivileged = workspaceAccount([PortalSession::ENTRY_PERMISSION]);
    $member = workspaceAccount();
    $member->forceFill(['last_sign_in_at' => now()])->save();
    $unverified = User::factory()->unverified()->create();
    $role = workspaceRole($team, 'Reader');
    $membership = workspaceMembership($team, $member, true, [$role]);
    $unverifiedMembership = workspaceMembership($team, $unverified, roles: [$role]);
    $otherMembership = workspaceMembership($other, $member, true);
    $app = '/api/v1/teams/'.$team->id.'/members';
    $this->actingAs($viewer, 'web')->withSession(workspaceProof($viewer));
    $list = $this->getJson($app)->assertOk()->json('items');
    $indexed = array_column($list, null, 'id');
    expect($indexed[$membership->id]['presence'])->toBe('unknown')->and($indexed[$membership->id]['email_verified'])->toBeTrue()->and($indexed[$unverifiedMembership->id]['email_verified'])->toBeFalse();
    $detail = $this->getJson($app.'/'.$membership->id)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header())
        ->assertJsonPath('team_id', $team->id)->assertJsonPath('id', $membership->id)->assertJsonPath('user_id', (string) $member->id)
        ->assertJsonPath('email_verified', true)->assertJsonPath('presence', 'unknown')->assertJsonPath('team_admin', true)->assertJsonPath('effective', true)->assertJsonPath('roles.0.id', $role->id)->json();
    $keys = array_keys($detail);
    sort($keys);
    $expected = ['team_id', 'id', 'user_id', 'name', 'username', 'email_verified', 'presence', 'presence_last_seen_at', 'active', 'team_admin', 'effective', 'workspace_eligible', 'roles', 'created_at', 'updated_at'];
    sort($expected);
    expect($keys)->toBe($expected);
    expect(json_encode($detail))->not->toContain($member->email, 'last_sign_in_at', 'last_active_at', 'session', 'password', 'console_access', 'can_reset_email');
    $this->getJson('/api/v1/users/'.$member->id)->assertForbidden();
    $this->getJson($app.'/'.$otherMembership->id)->assertNotFound();
    $this->getJson($app.'/'.$unverifiedMembership->id)->assertOk()->assertJsonPath('email_verified', false)->assertJsonPath('effective', false);
    $team->update(['active' => false]);
    $this->getJson($app.'/'.$membership->id)->assertOk()->assertJsonPath('effective', false)->assertJsonPath('presence', 'unknown');
    $this->actingAs($unprivileged, 'web')->withSession(workspaceProof($unprivileged));
    $this->getJson($app.'/'.$membership->id)->assertForbidden();
    $this->getJson('/api/v1/teams/'.Str::uuid7().'/members/'.Str::uuid7())->assertForbidden();
});

it('requires current workspace member-view capability and never uses global directory authority in that context', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $team = workspaceTeam('Scoped inspector');
    $other = workspaceTeam('Private inspector');
    $reader = workspaceAccount();
    $historyOnly = workspaceAccount([PortalSession::ENTRY_PERMISSION, 'teams.view', 'users.view']);
    $target = workspaceAccount();
    $readRole = workspaceRole($team, 'Member reader');
    $historyRole = workspaceRole($team, 'History reader', ['team.activity.view']);
    $readerMembership = workspaceMembership($team, $reader, roles: [$readRole, $historyRole]);
    workspaceMembership($team, $historyOnly, roles: [$historyRole]);
    $targetMembership = workspaceMembership($team, $target, roles: [$readRole]);
    $outside = workspaceMembership($other, $target, true);
    $scope = '/api/v1/workspace/'.$team->id.'/members';
    $this->actingAs($reader, 'web')->withSession(workspaceProof($reader));
    $this->getJson($scope.'/'.$targetMembership->id)->assertOk()->assertJsonPath('team_id', $team->id)->assertJsonPath('presence', 'unknown')->assertJsonMissingPath('console_access')->assertJsonMissingPath('can_reset_email');
    $this->getJson($scope.'/'.$outside->id)->assertNotFound();
    $this->getJson('/api/v1/workspace/'.$other->id.'/members/'.$outside->id)->assertNotFound();
    $this->getJson('/api/v1/users/'.$target->id)->assertForbidden();
    $this->actingAs($historyOnly, 'web')->withSession(workspaceProof($historyOnly));
    $this->getJson($scope.'/'.$targetMembership->id)->assertForbidden();
    $this->actingAs($reader->fresh(), 'web')->withSession(workspaceProof($reader->fresh()));
    DB::table('team_role_assignments')->where('membership_id', $readerMembership->id)->where('team_role_id', $readRole->id)->delete();
    $this->getJson($scope.'/'.$targetMembership->id)->assertForbidden();
    $readerMembership->update(['team_admin' => true]);
    $this->getJson($scope.'/'.$targetMembership->id)->assertOk();
    $team->update(['active' => false]);
    $this->getJson($scope.'/'.$targetMembership->id)->assertForbidden();
    $team->update(['active' => true]);
    $readerMembership->update(['active' => false]);
    // Current membership is gone, regardless of the previous successful read.
    $this->getJson($scope.'/'.$targetMembership->id)->assertForbidden();
});

it('does not expose the scoped member inspector when Teams mode is disabled', function (): void {
    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams OFF required.');
    }
    $user = workspaceAccount([PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($user, 'web')->withSession(workspaceProof($user));
    $team = Str::uuid7();
    $id = Str::uuid7();
    $this->getJson('/api/v1/teams/'.$team.'/members/'.$id)->assertNotFound();
    $this->getJson('/api/v1/workspace/'.$team.'/members/'.$id)->assertNotFound();
});

it('authorizes only the exact eligible scoped administrator to manage the workspace admin flag', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    $admin = workspaceAccount();
    $member = workspaceAccount();
    $target = workspaceAccount();
    $unverified = workspaceAccount();
    $unverified->forceFill(['email_verified_at' => null])->save();
    $team = workspaceTeam('Admin assignment');
    $outside = workspaceTeam('Another team');
    $role = workspaceRole($team, 'Reader');
    $adminMembership = workspaceMembership($team, $admin, true);
    workspaceMembership($team, $member, false, [$role]);
    $scope = '/api/v1/workspace/'.$team->id;
    $body = ['version' => 1, 'user_id' => (string) $target->id, 'recipient_username' => $target->username, 'role_ids' => [], 'team_admin' => true];

    $this->actingAs($member, 'web')->withSession(workspaceProof($member, true));
    $this->getJson($scope)->assertOk()->assertJsonPath('capabilities.manage_admins', false);
    $this->postJson($scope.'/members', $body)->assertForbidden();

    $this->actingAs($admin, 'web')->withSession(workspaceProof($admin));
    $this->getJson($scope)->assertOk()->assertJsonPath('capabilities.manage_admins', true)->assertJsonPath('capabilities.manage_roles', false);
    $this->postJson($scope.'/members', $body)->assertStatus(423);
    $this->withSession(workspaceProof($admin, true))->patchJson($scope.'/members/'.$adminMembership->id, ['version' => 1, 'role_ids' => [$role->id], 'team_admin' => false])->assertConflict();
    $this->postJson($scope.'/members', [...$body, 'user_id' => (string) $unverified->id, 'recipient_username' => $unverified->username])->assertUnprocessable();
    $this->postJson('/api/v1/workspace/'.$outside->id.'/members', $body)->assertNotFound();
    $this->postJson($scope.'/members', $body)->assertOk()->assertJsonPath('version', 2);
    $assigned = TeamMembership::query()->where('team_id', $team->id)->where('user_id', $target->id)->firstOrFail();
    expect($assigned->team_admin)->toBeTrue();
    expect($target->fresh()->getAllPermissions())->toBeEmpty();
    $change = ['version' => 2, 'role_ids' => [$role->id], 'team_admin' => false];
    $this->patchJson($scope.'/members/'.$assigned->id, $change)->assertStatus(423);
    $this->withSession(workspaceProof($admin, true))->patchJson($scope.'/members/'.$assigned->id, $change)->assertOk()->assertJsonPath('version', 3);
    expect($assigned->fresh()->team_admin)->toBeFalse();
    expect($adminMembership->fresh()->team_admin)->toBeTrue();
});
