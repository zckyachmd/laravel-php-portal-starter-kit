<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Queries\Roles\AppRoleQuery;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\AppRoleDirectory;
use App\Services\Access\PermissionCatalog;
use App\Services\Auth\MfaPolicyRules;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function appRoleFixture(string $name, array $permissions = [], ?string $systemKind = null): Role
{
    $role = Role::create(['name' => $name, 'guard_name' => 'web']);
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($name), 'version' => 1, 'system_kind' => $systemKind]);
    $role->syncPermissions($permissions);

    return $role;
}

function appRoleActor(array $permissions = []): User
{
    $actor = User::factory()->create();
    $actor->givePermissionTo([PortalSession::ENTRY_PERMISSION, ...$permissions]);

    return $actor;
}

it('reads the code-owned role catalogue without inferring protection from a name or exposing assignments without user read', function (): void {
    $role = appRoleFixture('Super Admin', ['modules.view']);
    $target = User::factory()->create();
    $target->assignRole($role);
    $this->getJson('/api/v1/roles')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    $actor = appRoleActor(['roles.view']);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)])->actingAs($actor, 'web');
    $page = $this->getJson('/api/v1/roles')->assertOk()->assertJsonPath('can_manage', false)->assertJsonPath('can_view_assignments', false)->json();
    expect($page['items'][0])->toMatchArray(['id' => (string) $role->id, 'protected' => false, 'assigned_users' => 1]);
    expect($page['items'][0])->not->toHaveKey('scope');
    $this->getJson('/api/v1/roles/'.$role->id.'/assignments')->assertForbidden();
    $actor->givePermissionTo('users.view');
    $this->getJson('/api/v1/roles/'.$role->id.'/assignments')->assertOk()->assertJsonPath('items.0.id', (string) $target->id);
    $this->postJson('/api/v1/roles', ['name' => 'Example', 'description' => null, 'permissions' => ['roles.view']])->assertForbidden();
});

it('loads a bounded role page and assignment rows without per-role permission queries', function (): void {
    $read = app(AppRoleQuery::class);
    $measure = function (callable $read): array {
        DB::flushQueryLog();
        DB::enableQueryLog();
        try {
            return [$read(), DB::getQueryLog()];
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }
    };
    $first = appRoleFixture('Budget 01', ['modules.view', 'modules.manage']);
    [$one, $oneQueries] = $measure(fn () => $read->list('all', 'Budget ', 'name', 'asc', 1));
    expect($one['total'])->toBe(1)->and(count($oneQueries))->toBe(3);
    $expected = [(string) $first->id => ['modules.manage', 'modules.view']];
    for ($index = 2; $index <= 12; $index++) {
        $keys = $index % 2 === 0 ? [] : ['roles.view'];
        $role = appRoleFixture(sprintf('Budget %02d', $index), $keys);
        $expected[(string) $role->id] = $keys;
    }
    $foreign = Role::create(['name' => 'Budget foreign', 'guard_name' => 'api']);
    DB::table('roles')->where('id', $foreign->id)->update(['name_key' => 'budget foreign', 'definition_version' => 1, 'version' => 1]);
    $undefined = Role::create(['name' => 'Budget undefined', 'guard_name' => 'web']);
    DB::table('permissions')->insertOrIgnore(['name' => PermissionCatalog::RETIRED_GLOBAL[0], 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now()]);
    $retired = DB::table('permissions')->where('name', PermissionCatalog::RETIRED_GLOBAL[0])->where('guard_name', 'web')->value('id');
    $wrongGuard = DB::table('permissions')->insertGetId(['name' => 'synthetic.foreign', 'guard_name' => 'api', 'created_at' => now(), 'updated_at' => now()]);
    DB::table('role_has_permissions')->insert([['role_id' => $first->id, 'permission_id' => $retired], ['role_id' => $first->id, 'permission_id' => $wrongGuard]]);
    $target = User::factory()->create();
    $target->assignRole($first);

    [$many, $manyQueries] = $measure(fn () => $read->list('all', 'Budget ', 'name', 'asc', 1));
    expect($many['total'])->toBe(12)->and(count($manyQueries))->toBe(3);
    expect(array_column($many['items'], 'id'))->toBe(array_map('strval', array_keys($expected)));
    foreach ($many['items'] as $row) {
        expect($row['permissions'])->toBe($expected[$row['id']]);
    }
    expect($many['items'][0]['assigned_users'])->toBe(1);
    expect($read->show((string) $first->id))->toBe($many['items'][0]);
    [$assignments, $assignmentQueries] = $measure(fn () => $read->assignments((string) $first->id, '', 1));
    expect($assignments['total'])->toBe(1)->and($assignments['items'][0]['id'])->toBe((string) $target->id)
        ->and(count($assignmentQueries))->toBe(3);
    expect(collect($assignmentQueries)->contains(fn (array $query): bool => str_contains($query['query'], 'role_has_permissions')))->toBeFalse();
    foreach ([$foreign, $undefined] as $hidden) {
        expect(fn () => $read->show((string) $hidden->id))->toThrow(HttpException::class);
        expect(fn () => $read->assignments((string) $hidden->id, '', 1))->toThrow(HttpException::class);
    }
    [$empty, $emptyQueries] = $measure(fn () => $read->list('all', 'No matching budget role', 'name', 'asc', 1));
    expect($empty['items'])->toBe([])->and(count($emptyQueries))->toBe(2);
});

it('requires fresh proof and exact grantable dependency-closed permissions and never assigns a new definition', function (): void {
    $actor = appRoleActor(['roles.view', 'roles.manage', 'modules.view', 'modules.manage']);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)])->actingAs($actor, 'web');
    $payload = ['name' => 'Navigation Editor', 'description' => 'Example role', 'permissions' => ['modules.view', 'modules.manage']];
    $this->postJson('/api/v1/roles', $payload)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson('/api/v1/roles', [...$payload, 'permissions' => ['modules.manage']])->assertUnprocessable()->assertJsonValidationErrors('permissions');
    $this->postJson('/api/v1/roles', [...$payload, 'permissions' => ['users.view']])->assertForbidden();
    $this->postJson('/api/v1/roles', [...$payload, 'scope' => 'team'])->assertUnprocessable();
    $response = $this->postJson('/api/v1/roles', $payload)->assertCreated()->assertJsonPath('version', 1)->assertJsonPath('assigned_users', 0)->json();
    expect($response['permissions'])->toBe(['modules.manage', 'modules.view']);
    $this->assertDatabaseCount('model_has_roles', 0);
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(1);
    $this->postJson('/api/v1/roles', [...$payload, 'name' => 'Second role'])->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson('/api/v1/roles', [...$payload, 'name' => 'NAVIGATION EDITOR'])->assertUnprocessable()->assertJsonValidationErrors('name');
    $this->postJson('/api/v1/roles', [...$payload, 'name' => 'Super Admin'])->assertUnprocessable()->assertJsonValidationErrors('name');
});

it('updates only eligible definitions with CAS, rejects protected and non-delegable existing permissions', function (): void {
    $actor = appRoleActor(['roles.view', 'roles.manage', 'modules.view', 'modules.manage']);
    $target = appRoleFixture('Navigation Reader', ['modules.view']);
    $protected = appRoleFixture('Built in', ['modules.view'], 'super_admin');
    $outside = appRoleFixture('User Reader', ['users.view']);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $payload = ['name' => 'Navigation Maintainer', 'description' => null, 'permissions' => ['modules.view', 'modules.manage'], 'version' => 1];
    $this->patchJson('/api/v1/roles/'.$protected->id, $payload)->assertForbidden();
    $this->patchJson('/api/v1/roles/'.$outside->id, $payload)->assertForbidden();
    $this->patchJson('/api/v1/roles/'.$target->id, $payload)->assertOk()->assertJsonPath('version', 2);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->patchJson('/api/v1/roles/'.$target->id, $payload)->assertConflict();
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(1);
});

it('archives and restores a role without restoring its former assignments or altering historical MFA rules', function (): void {
    $actor = appRoleActor(['roles.view', 'roles.manage', 'modules.view']);
    $target = User::factory()->create();
    $role = appRoleFixture('Navigation Reader', ['modules.view']);
    $target->assignRole($role);
    DB::table('mfa_rules')->insert(['id' => (string) Str::uuid7(), 'target_key' => 'app_role:'.$role->id, 'kind' => 'app_role', 'app_role_id' => (string) $role->id, 'created_at' => now(), 'updated_at' => now()]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    expect(app(MfaPolicyRules::class)->requires($target))->toBeTrue();
    $this->postJson('/api/v1/roles/'.$role->id.'/archive', ['version' => 1])->assertOk()->assertJsonPath('archived', true)->assertJsonPath('assigned_users', 0)->assertJsonPath('version', 2);
    expect($target->fresh()->roles()->count())->toBe(0);
    expect((int) $target->fresh()->access_revision)->toBe(2);
    expect(app(MfaPolicyRules::class)->requires($target->fresh()))->toBeFalse();
    expect(array_column(app(MfaPolicyRules::class)->targets(), 'app_role_id'))->not->toContain((string) $role->id);
    $this->assertDatabaseHas('mfa_rules', ['target_key' => 'app_role:'.$role->id]);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson('/api/v1/roles/'.$role->id.'/restore', ['version' => 2])->assertOk()->assertJsonPath('archived', false)->assertJsonPath('assigned_users', 0)->assertJsonPath('version', 3);
    expect($target->fresh()->roles()->count())->toBe(0);
    expect(app(MfaPolicyRules::class)->requires($target->fresh()))->toBeFalse();
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(2);
});

it('rolls back role archive that would remove the final eligible administrator', function (): void {
    $role = appRoleFixture('Existing administrator', [PortalSession::ENTRY_PERMISSION, 'roles.view', 'roles.manage', 'users.view', 'users.manage', 'users.assign']);
    $actor = User::factory()->create();
    $actor->assignRole($role);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $this->postJson('/api/v1/roles/'.$role->id.'/archive', ['version' => 1])->assertConflict();
    expect($actor->fresh()->roles()->whereKey($role->id)->exists())->toBeTrue();
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 1, 'archived_at' => null]);
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(0);
});

it('explicitly provisions only the exact approved single-member role and never infers protection from its name', function (): void {
    $role = appRoleFixture('Existing operator', [PortalSession::ENTRY_PERMISSION]);
    $other = appRoleFixture('Super Admin', ['modules.view']);
    $user = User::factory()->create();
    $user->assignRole($role);
    $this->artisan('roles:bootstrap-super-admin', ['role' => (string) $role->id, 'user' => (string) $user->id, '--no-interaction' => true])->assertExitCode(1);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'system_kind' => null]);
    $this->artisan('roles:bootstrap-super-admin', ['role' => (string) $role->id, 'user' => (string) $user->id])
        ->expectsConfirmation('Designate or reconcile ONLY the specified existing verified account and its single-member web role with the code-owned administrator capabilities?', 'yes')->assertExitCode(0);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'system_kind' => 'super_admin']);
    $this->assertDatabaseHas('roles', ['id' => $other->id, 'system_kind' => null]);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'role', 'target_ref' => $role->id, 'actor_kind' => 'system', 'causer_id' => null, 'event' => 'system_role_designated']);
    expect($role->fresh()->permissions()->pluck('name')->sort()->values()->all())->toBe(collect(array_keys(PermissionCatalog::availableGlobal()))->sort()->values()->all());
    expect($other->fresh()->permissions()->pluck('name')->all())->toBe(['modules.view']);
});

it('shares exact grant and removal with a locked audit, without granting a protected role or self-assignment', function (): void {
    $actor = appRoleActor(['users.view', 'users.assign', 'modules.view']);
    $target = User::factory()->create();
    $role = appRoleFixture('Navigation Reader', ['modules.view']);
    $protected = appRoleFixture('Built in', ['modules.view'], 'super_admin');
    DB::transaction(function () use ($actor, $target, $role): void {
        AccessMutationLock::acquire();
        $directory = app(AppRoleDirectory::class);
        expect($directory->grantLocked($actor, $target, (string) $role->id))->toBeTrue();
        expect($directory->grantLocked($actor, $target, (string) $role->id))->toBeFalse();
        expect($directory->removeLocked($actor, $target, (string) $role->id))->toBeTrue();
    });
    expect($target->fresh()->roles()->count())->toBe(0);
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(2);
    foreach ([[$actor, $role], [$target, $protected]] as [$recipient, $definition]) {
        expect(fn () => DB::transaction(function () use ($actor, $recipient, $definition): void {
            AccessMutationLock::acquire();
            app(AppRoleDirectory::class)->grantLocked($actor, $recipient, (string) $definition->id);
        }))->toThrow(HttpException::class);
    }
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(2);
});

it('keeps permission catalogue and delegation consistent with the installed Teams mode', function (): void {
    $actor = appRoleActor(['roles.view', 'roles.manage']);
    $teamMode = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace;
    $keys = array_keys(PermissionCatalog::availableGlobal());
    expect(in_array('teams.view', $keys, true))->toBe($teamMode);
    expect(in_array('users.requests.manage', $keys, true))->toBe(! $teamMode);
    expect($keys)->toContain('users.invitations.manage')->not->toContain('teams.members.reset_email');
    expect(in_array('teams.invitations.manage', $keys, true))->toBe($teamMode);
    expect(array_keys(PermissionCatalog::availableTeam()))->not->toContain('team.members.reset_email');
    expect(DB::table('permissions')->where('name', 'teams.view')->exists())->toBe($teamMode);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $unavailable = $teamMode ? 'users.requests.manage' : 'teams.view';
    $this->postJson('/api/v1/roles', ['name' => 'Unavailable feature', 'description' => null, 'permissions' => [$unavailable]])->assertUnprocessable();
});

it('preserves Team Workspace admission for the last eligible Team administrator when their separate App Role loses entry', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Teams-enabled installation only.');
    }
    $actor = appRoleActor(['roles.view', 'roles.manage', 'modules.view', 'users.view', 'users.assign']);
    $target = User::factory()->create();
    $role = appRoleFixture('Team console entrant', [PortalSession::ENTRY_PERMISSION, 'modules.view']);
    $target->assignRole($role);
    $team = Team::create(['name' => 'Synthetic Team', 'description' => '', 'active' => true]);
    TeamMembership::create(['team_id' => $team->getKey(), 'user_id' => $target->getKey(), 'active' => true, 'team_admin' => true]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $this->patchJson('/api/v1/roles/'.$role->id, ['version' => 1, 'name' => 'Team console entrant', 'description' => null, 'permissions' => ['modules.view']])->assertOk()->assertJsonPath('version', 2);
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 2, 'archived_at' => null]);
    $this->assertDatabaseHas('team_memberships', ['team_id' => $team->getKey(), 'user_id' => $target->getKey(), 'active' => true, 'team_admin' => true]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($target->fresh())])->actingAs($target->fresh(), 'web');
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/workspace/'.$team->getKey())->assertOk()->assertJsonPath('effective_admins', 1);
    $this->getJson('/api/v1/modules')->assertForbidden();
});

it('rejects indirect self-lockout even when another administrator remains', function (): void {
    $keys = [PortalSession::ENTRY_PERMISSION, 'roles.view', 'roles.manage', 'users.view', 'users.manage', 'users.assign'];
    $role = appRoleFixture('Acting administrator', $keys);
    $actor = User::factory()->create();
    $actor->assignRole($role);
    appRoleActor(array_values(array_diff($keys, [PortalSession::ENTRY_PERMISSION])));
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $this->patchJson('/api/v1/roles/'.$role->id, ['version' => 1, 'name' => 'Acting administrator', 'description' => null, 'permissions' => [PortalSession::ENTRY_PERMISSION, 'roles.view']])->assertConflict();
    $this->postJson('/api/v1/roles/'.$role->id.'/archive', ['version' => 1])->assertConflict();
    $this->assertDatabaseHas('roles', ['id' => $role->id, 'version' => 1, 'archived_at' => null]);
    expect($actor->fresh()->roles()->whereKey($role->id)->exists())->toBeTrue();
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(0);
});

it('invalidates a previously reviewed archive count when a role receives or loses an assignment', function (): void {
    $actor = appRoleActor(['roles.view', 'roles.manage', 'users.view', 'users.assign', 'modules.view']);
    $target = User::factory()->create();
    $role = appRoleFixture('Test assigned role', ['modules.view']);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp])->actingAs($actor, 'web');
    $this->getJson('/api/v1/roles/'.$role->id)->assertOk()->assertJsonPath('version', 1)->assertJsonPath('assigned_users', 0);
    DB::transaction(function () use ($actor, $target, $role): void {
        AccessMutationLock::acquire();
        $directory = app(AppRoleDirectory::class);
        expect($directory->grantLocked($actor, $target, (string) $role->id))->toBeTrue();
        expect($directory->grantLocked($actor, $target, (string) $role->id))->toBeFalse();
    });
    $this->postJson('/api/v1/roles/'.$role->id.'/archive', ['version' => 1])->assertConflict();
    $this->getJson('/api/v1/roles/'.$role->id)->assertOk()->assertJsonPath('version', 2)->assertJsonPath('assigned_users', 1);
    DB::transaction(function () use ($actor, $target, $role): void {
        AccessMutationLock::acquire();
        $directory = app(AppRoleDirectory::class);
        expect($directory->removeLocked($actor, $target, (string) $role->id))->toBeTrue();
        expect($directory->removeLocked($actor, $target, (string) $role->id))->toBeFalse();
    });
    $this->postJson('/api/v1/roles/'.$role->id.'/archive', ['version' => 2])->assertConflict();
    $this->getJson('/api/v1/roles/'.$role->id)->assertOk()->assertJsonPath('version', 3)->assertJsonPath('assigned_users', 0);
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(2);
});

it('supports an explicit all-statuses role list while preserving the active default', function (): void {
    $active = appRoleFixture('Active role', ['modules.view']);
    $archived = appRoleFixture('Archived role', ['modules.view']);
    DB::table('roles')->whereNotNull('name_key')->where('id', $archived->id)->update(['archived_at' => now()]);
    $actor = appRoleActor(['roles.view']);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $this->getJson('/api/v1/roles')->assertOk()->assertJsonCount(1, 'items')->assertJsonPath('items.0.id', (string) $active->id);
    $this->getJson('/api/v1/roles?status=archived')->assertOk()->assertJsonCount(1, 'items')->assertJsonPath('items.0.id', (string) $archived->id);
    $this->getJson('/api/v1/roles?status=all')->assertOk()->assertJsonCount(2, 'items');
});

it('preserves exact role/list assignment projection, literal search and clamped pages', function (): void {
    $literal = appRoleFixture('Read 100%_literal', ['roles.view', 'users.view']);
    $other = appRoleFixture('Read 100xxliteral', ['roles.view']);
    $target = User::factory()->create(['name' => 'Synthetic %_ Member']);
    $second = User::factory()->create(['name' => 'Synthetic xx Member']);
    $target->assignRole($literal);
    $second->assignRole($literal);
    $actor = appRoleActor(['roles.view', 'users.view']);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $expected = [
        'id' => (string) $literal->id, 'name' => 'Read 100%_literal', 'description' => null,
        'protected' => false, 'archived' => false, 'version' => 1, 'assigned_users' => 2,
        'permissions' => ['roles.view', 'users.view'],
    ];
    $this->getJson('/api/v1/roles?search='.rawurlencode('100%_').'&page=100')->assertOk()
        ->assertJsonPath('page', 1)->assertJsonPath('total', 1)->assertJsonPath('items', [$expected]);
    $this->getJson('/api/v1/roles?search=Read%20100&sort=assigned_users&direction=desc')->assertOk()
        ->assertJsonPath('items.0.id', (string) $literal->id)->assertJsonPath('items.1.id', (string) $other->id);
    $this->getJson('/api/v1/roles/'.$literal->id)->assertOk()->assertExactJson($expected);
    $this->getJson('/api/v1/roles/'.$literal->id.'/assignments?search='.rawurlencode('%_').'&page=100')->assertOk()->assertExactJson([
        'role_id' => (string) $literal->id, 'items' => [['id' => (string) $target->id, 'name' => $target->name, 'email' => $target->email, 'status' => 'active']],
        'page' => 1, 'per_page' => 20, 'total' => 1,
    ]);
    $this->getJson('/api/v1/roles/0'.$literal->id)->assertNotFound();
    $this->getJson('/api/v1/roles/0'.$literal->id.'/assignments')->assertNotFound();
});

it('preserves role mutation authorization-validation-proof precedence and consumes proof only after success', function (): void {
    $actor = appRoleActor(['roles.view', 'modules.view']);
    $this->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
    $path = '/api/v1/roles';
    $valid = ['name' => 'Synthetic boundary role', 'description' => null, 'permissions' => ['modules.view']];
    $this->postJson($path, ['unexpected' => true])->assertForbidden();
    $actor->givePermissionTo('roles.manage');
    $actor->refresh();
    $this->postJson($path, ['unexpected' => true])->assertUnprocessable()->assertJsonValidationErrors('role');
    $this->postJson($path, $valid)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp + 60]);
    $this->postJson($path, $valid)->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp - 300]);
    $this->postJson($path, $valid)->assertStatus(423);
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(0);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson($path, $valid)->assertCreated();
    $this->postJson($path, [...$valid, 'name' => 'Synthetic boundary second'])->assertStatus(423);
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp]);
    $this->postJson($path, $valid)->assertUnprocessable()->assertJsonValidationErrors('name');
    $this->postJson($path, [...$valid, 'name' => 'Synthetic boundary second'])->assertCreated();
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(2);
});
