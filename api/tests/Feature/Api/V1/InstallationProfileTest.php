<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use App\Queries\Teams\TeamMembershipDirectoryQuery;
use App\Services\Installation\CanonicalSchema;
use App\Services\Installation\InstallationProfile;
use App\Support\Installation\ProductProfile;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/** Test-only owner-level tampering, never a runtime repair/bypass. */
function removeInstallationIdentityProtectionForFixture(): void
{
    if (DB::getDriverName() === 'pgsql') {
        DB::statement('DROP TRIGGER installation_identity_immutable ON installation_identity');
    } else {
        DB::statement('DROP TRIGGER installation_identity_immutable_update');
        DB::statement('DROP TRIGGER installation_identity_immutable_delete');
    }
}

it('binds the current product mode durably and installs team tables only for team-workspace mode', function (): void {
    $mode = ProductProfile::teamsMode();
    expect(app(InstallationProfile::class)->verify())->toBe($mode);
    expect(app(TeamMembershipDirectoryQuery::class)->findActive((string) Str::uuid7(), (string) Str::uuid7()))->toBeNull();
    $this->artisan('app:check')->expectsOutputToContain('Portal administrator bootstrap is pending.')->assertFailed();
    foreach (CanonicalSchema::TEAM_TABLES as $table) {
        expect(Schema::hasTable($table))->toBe($mode === TeamsMode::TeamWorkspace);
    }
    $this->assertDatabaseHas('installation_identity', ['id' => 1, 'teams_mode' => $mode->value, 'schema_contract' => ProductProfile::schemaContract()]);
});

it('reports mismatched or missing installation identities and cannot overwrite them', function (): void {
    removeInstallationIdentityProtectionForFixture();
    $opposite = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace ? TeamsMode::SingleWorkspace : TeamsMode::TeamWorkspace;
    DB::table('installation_identity')->where('id', 1)->update(['teams_mode' => $opposite->value]);
    expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class);
    $this->assertDatabaseHas('installation_identity', ['id' => 1, 'teams_mode' => $opposite->value]);
    DB::table('installation_identity')->where('id', 1)->delete();
    expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class);
    expect(DB::table('installation_identity')->count())->toBe(0);
});

it('rejects ordinary mutation and extra rows on an installed identity', function (): void {
    $row = (array) DB::table('installation_identity')->sole();
    foreach ([fn () => DB::table('installation_identity')->update(['product_id' => (string) Str::uuid()]), fn () => DB::table('installation_identity')->update(['schema_contract' => 6]), fn () => DB::table('installation_identity')->delete(), fn () => DB::table('installation_identity')->insert([...$row, 'id' => 2])] as $mutate) {
        expect(fn () => DB::transaction($mutate))->toThrow(QueryException::class);
    }
    if (DB::getDriverName() === 'sqlite') {
        expect(fn () => DB::transaction(fn () => DB::table('installation_identity')->insertOrIgnore([...$row, 'product_id' => (string) Str::uuid()])))->toThrow(QueryException::class);
    }
    expect((array) DB::table('installation_identity')->sole())->toBe($row)
        ->and(app(InstallationProfile::class)->verify())->toBe(ProductProfile::teamsMode());
});

it('rejects a different same-mode product identity', function (): void {
    removeInstallationIdentityProtectionForFixture();
    $different = [...ProductProfile::current(), 'product_id' => (string) Str::uuid()];
    DB::table('installation_identity')->update(['product_id' => $different['product_id'], 'identity_fingerprint' => ProductProfile::fingerprint($different)]);
    $this->getJson('/api/v1/auth/session')->assertServiceUnavailable();
    $this->artisan('app:check')->assertFailed();
});

it('supports exact same-team assignment identity in an isolated team schema fixture', function (): void {
    if (ProductProfile::teamsMode() === TeamsMode::SingleWorkspace) {
        $this->markTestSkipped('Team relational constraints are exercised on the native Teams workspace schema.');
    }
    expect(app(InstallationProfile::class)->verify())->toBe(TeamsMode::TeamWorkspace);
    $a = Team::createQuietly(['name' => 'Alpha']);
    $b = Team::createQuietly(['name' => 'Beta']);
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
    expect(TeamMembershipDirectoryQuery::readTeamWorkspaceMembership($member->getKey(), $a->getKey()))->toBe(['membership_id' => $ma->getKey(), 'role_ids' => [$ra->getKey()]]);
    expect(TeamMembershipDirectoryQuery::readTeamWorkspaceMembership($member->getKey(), $b->getKey()))->toBeNull();
    $ra->update(['active' => false]);
    expect(TeamMembershipDirectoryQuery::readTeamWorkspaceMembership($member->getKey(), $a->getKey()))->toBe(['membership_id' => $ma->getKey(), 'role_ids' => []]);
    $a->update(['active' => false]);
    expect(TeamMembershipDirectoryQuery::readTeamWorkspaceMembership($member->getKey(), $a->getKey()))->toBeNull();
});

it('enforces relational integrity on team assignment rows', function (): void {
    if (ProductProfile::teamsMode() === TeamsMode::SingleWorkspace) {
        $this->markTestSkipped('Team relational constraints are exercised on the native Teams workspace schema.');
    }
    $a = Team::createQuietly(['name' => 'Alpha']);
    $b = Team::createQuietly(['name' => 'Beta']);
    $member = TeamMembership::create(['team_id' => $a->getKey(), 'user_id' => User::factory()->create()->getKey()]);
    $otherRole = TeamRole::create(['team_id' => $b->getKey(), 'name' => 'Viewer']);
    expect(fn () => DB::transaction(fn () => TeamRoleAssignment::create([
        'team_id' => $a->getKey(), 'membership_id' => $member->getKey(), 'team_role_id' => $otherRole->getKey(),
    ])))->toThrow(QueryException::class);
    $this->assertDatabaseCount('team_role_assignments', 0);
});

it('keeps membership and role definitions unique within each team', function (): void {
    if (ProductProfile::teamsMode() === TeamsMode::SingleWorkspace) {
        $this->markTestSkipped('Team relational constraints are exercised on the native Teams workspace schema.');
    }
    $team = Team::createQuietly(['name' => 'Alpha']);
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
    removeInstallationIdentityProtectionForFixture();
    $opposite = ProductProfile::teamsMode() === TeamsMode::TeamWorkspace ? TeamsMode::SingleWorkspace : TeamsMode::TeamWorkspace;
    DB::table('installation_identity')->where('id', 1)->update(['teams_mode' => $opposite->value]);
    $this->getJson('/api/v1/auth/session')->assertServiceUnavailable()->assertHeader('Cache-Control', 'no-store, private');
    $this->getJson('/api/v1/health')->assertOk();
});

it('refuses to synthesize or repair an installed profile through the actual installation command', function (): void {
    removeInstallationIdentityProtectionForFixture();
    User::factory()->create();
    $mode = ProductProfile::teamsMode();
    $opposite = $mode === TeamsMode::TeamWorkspace ? TeamsMode::SingleWorkspace : TeamsMode::TeamWorkspace;
    $snapshot = fn (): array => [
        'tables' => collect(Schema::getTables())->pluck('name')->sort()->values()->all(),
        'ledger' => DB::table('migrations')->orderBy('migration')->get()->toJson(),
        'profile' => DB::table('installation_identity')->orderBy('id')->get()->toJson(),
        'users' => DB::table('users')->orderBy('id')->pluck('id')->all(),
        'settings' => DB::table('settings')->orderBy('id')->get()->toJson(),
        'revisions' => DB::table('settings_revisions')->orderBy('domain')->get()->toJson(),
        'permissions' => DB::table(config('permission.table_names.permissions'))->count(),
        'role_grants' => DB::table(config('permission.table_names.role_has_permissions'))->count(),
    ];
    foreach ([$opposite->value, null] as $invalidMode) {
        if ($invalidMode === null) {
            DB::table('installation_identity')->where('id', 1)->delete();
        } else {
            DB::table('installation_identity')->where('id', 1)->update(['teams_mode' => $invalidMode]);
        }

        $before = $snapshot();
        foreach (['app:check', 'app:install', 'app:install --deploy'] as $command) {
            $this->artisan($command)
                ->assertFailed();
            expect($snapshot())->toBe($before);
        }
    }
});

it('rejects an unexpected team table in the single-workspace installation', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::SingleWorkspace) {
        $this->markTestSkipped('This invariant applies to the native single-workspace schema.');
    }
    expect(Schema::hasTable('teams'))->toBeFalse();
    Schema::create('teams', fn ($table) => $table->id());
    expect(fn () => app(InstallationProfile::class)->verify())->toThrow(RuntimeException::class, 'Installation team schema does not match the product source.');
});
