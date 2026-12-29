<?php

use App\Installation\InstallationProfile;
use App\Installation\InstallationProfileInstaller;
use App\Installation\ProductProfile;
use App\Installation\TeamMembershipDirectory;
use App\Installation\TeamSchema;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('binds the current product mode durably and installs team tables only for team-workspace mode', function (): void {
    $mode = ProductProfile::TEAMS_MODE;
    expect(app(InstallationProfile::class)->verify())->toBe($mode);
    expect(app(TeamMembershipDirectory::class)->findActive(1, (string) Str::uuid7()))->toBeNull();
    $this->artisan('portal:check-installation-profile')->assertSuccessful();
    foreach (TeamSchema::TABLES as $table) {
        expect(Schema::hasTable($table))->toBe($mode === TeamsMode::TeamWorkspace);
    }
    $this->assertDatabaseHas('portal_installation_profile', ['id' => 1, 'teams_mode' => $mode->value, 'schema_contract' => ProductProfile::SCHEMA_CONTRACT]);
});

it('reports mismatched or missing installation markers and cannot overwrite them', function (): void {
    $opposite = ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace ? TeamsMode::SingleWorkspace : TeamsMode::TeamWorkspace;
    DB::table('portal_installation_profile')->where('id', 1)->update(['teams_mode' => $opposite->value]);
    expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class);
    $this->assertDatabaseHas('portal_installation_profile', ['id' => 1, 'teams_mode' => $opposite->value]);
    DB::table('portal_installation_profile')->where('id', 1)->delete();
    expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class);
    expect(DB::table('portal_installation_profile')->count())->toBe(0);
});

it('supports exact same-team assignment identity in an isolated team schema fixture', function (): void {
    if (ProductProfile::TEAMS_MODE === TeamsMode::SingleWorkspace) {
        TeamSchema::create();
        expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class);
    } else {
        expect(app(InstallationProfile::class)->verify())->toBe(TeamsMode::TeamWorkspace);
    }
    $a = Team::create(['name' => 'Alpha']);
    $b = Team::create(['name' => 'Beta']);
    $member = User::factory()->create();
    $ma = TeamMembership::create(['team_id' => $a->getKey(), 'user_id' => $member->getKey(), 'active' => true, 'team_admin' => true]);
    $mb = TeamMembership::create(['team_id' => $b->getKey(), 'user_id' => $member->getKey(), 'active' => false, 'team_admin' => false]);
    $ra = TeamRole::create(['team_id' => $a->getKey(), 'name' => 'Viewer']);
    $rb = TeamRole::create(['team_id' => $b->getKey(), 'name' => 'Viewer']);
    $assignment = TeamRoleAssignment::create(['team_id' => $a->getKey(), 'membership_id' => $ma->getKey(), 'team_role_id' => $ra->getKey()]);
    foreach ([$a, $b, $ma, $mb, $ra, $rb, $assignment] as $entity) {
        expect(substr((string) $entity->getKey(), 14, 1))->toBe('7');
    }
    $this->assertDatabaseHas('team_memberships', ['id' => $ma->getKey(), 'team_admin' => true, 'active' => true]);
    $this->assertDatabaseHas('team_memberships', ['id' => $mb->getKey(), 'team_admin' => false, 'active' => false]);
    $this->assertDatabaseCount('team_role_assignments', 1);
    expect(TeamMembershipDirectory::readTeamWorkspaceMembership($member->getKey(), $a->getKey()))->toBe(['membership_id' => $ma->getKey(), 'role_ids' => [$ra->getKey()]]);
    expect(TeamMembershipDirectory::readTeamWorkspaceMembership($member->getKey(), $b->getKey()))->toBeNull();
    $ra->update(['active' => false]);
    expect(TeamMembershipDirectory::readTeamWorkspaceMembership($member->getKey(), $a->getKey()))->toBe(['membership_id' => $ma->getKey(), 'role_ids' => []]);
    $a->update(['active' => false]);
    expect(TeamMembershipDirectory::readTeamWorkspaceMembership($member->getKey(), $a->getKey()))->toBeNull();
});

it('enforces relational integrity on team assignment rows', function (): void {
    if (ProductProfile::TEAMS_MODE === TeamsMode::SingleWorkspace) {
        TeamSchema::create();
    }
    $a = Team::create(['name' => 'Alpha']);
    $b = Team::create(['name' => 'Beta']);
    $member = TeamMembership::create(['team_id' => $a->getKey(), 'user_id' => User::factory()->create()->getKey()]);
    $otherRole = TeamRole::create(['team_id' => $b->getKey(), 'name' => 'Viewer']);
    expect(fn () => DB::transaction(fn () => TeamRoleAssignment::create([
        'team_id' => $a->getKey(), 'membership_id' => $member->getKey(), 'team_role_id' => $otherRole->getKey(),
    ])))->toThrow(QueryException::class);
    $this->assertDatabaseCount('team_role_assignments', 0);
});

it('keeps membership and role definitions unique within each team', function (): void {
    if (ProductProfile::TEAMS_MODE === TeamsMode::SingleWorkspace) {
        TeamSchema::create();
    }
    $team = Team::create(['name' => 'Alpha']);
    $user = User::factory()->create();
    $membership = TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $user->getKey()]);
    $role = TeamRole::create(['team_id' => $team->getKey(), 'name' => 'Viewer']);
    $grant = ['team_id' => $team->getKey(), 'membership_id' => $membership->getKey(), 'team_role_id' => $role->getKey()];
    TeamRoleAssignment::create($grant);
    expect(fn () => DB::transaction(fn () => TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $user->getKey()])))->toThrow(QueryException::class);
    expect(fn () => DB::transaction(fn () => TeamRole::create(['team_id' => $team->getKey(), 'name' => 'Viewer'])))->toThrow(QueryException::class);
    expect(fn () => DB::transaction(fn () => TeamRoleAssignment::create($grant)))->toThrow(QueryException::class);
    $this->assertDatabaseCount('team_memberships', 1);
    $this->assertDatabaseCount('team_roles', 1);
    $this->assertDatabaseCount('team_role_assignments', 1);
});

it('rejects normal API requests when the durable marker mismatches while leaving liveness stateless', function (): void {
    $opposite = ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace ? TeamsMode::SingleWorkspace : TeamsMode::TeamWorkspace;
    DB::table('portal_installation_profile')->where('id', 1)->update(['teams_mode' => $opposite->value]);
    $this->getJson('/api/v1/auth/session')->assertServiceUnavailable()->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson('/api/v1/health')->assertOk();
});

it('runs the same internal installation path for an empty isolated team-workspace fixture', function (): void {
    if (ProductProfile::TEAMS_MODE === TeamsMode::SingleWorkspace) {
        Schema::drop('portal_installation_profile');
        app(InstallationProfileInstaller::class)->install(TeamsMode::TeamWorkspace);
    } else {
        expect(app(InstallationProfile::class)->verify())->toBe(TeamsMode::TeamWorkspace);
    }
    $this->assertDatabaseHas('portal_installation_profile', ['id' => 1, 'teams_mode' => 'team_workspace']);
    foreach (TeamSchema::TABLES as $table) {
        expect(Schema::hasTable($table))->toBeTrue();
        expect(DB::table($table)->count())->toBe(0);
    }
    expect(fn () => app(InstallationProfileInstaller::class)->install(TeamsMode::SingleWorkspace))->toThrow(RuntimeException::class);
});
