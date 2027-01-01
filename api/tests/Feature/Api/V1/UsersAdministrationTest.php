<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Activity;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function usersActor(array $permissions = []): User
{
    $actor = User::factory()->create();
    foreach ([PortalSession::ENTRY_PERMISSION, ...$permissions] as $key) {
        $actor->givePermissionTo(Permission::findOrCreate($key, 'web'));
    }

    return $actor;
}

function usersLogin(User $actor, bool $proof = false): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor),
        'auth.password_confirmed_at' => $proof ? now()->timestamp : null];
}

function usersRole(string $name, array $keys, ?string $system = null): Role
{
    $role = Role::findOrCreate($name, 'web');
    $role->syncPermissions(array_map(fn ($key) => Permission::findOrCreate($key, 'web'), $keys));
    DB::table('roles')->where('id', $role->id)->update(['definition_version' => 1, 'name_key' => Str::lower($name), 'version' => 1, 'system_kind' => $system]);

    return $role;
}

it('restricts user directory and detail to exact global readers and projects only safe fields', function (): void {
    $this->getJson('/api/v1/users')->assertUnauthorized();
    $ordinary = usersActor();
    $this->withSession(usersLogin($ordinary))->actingAs($ordinary, 'web')->getJson('/api/v1/users')->assertForbidden();
    $reader = usersActor(['users.view']);
    $target = User::factory()->create(['name' => 'First Account', 'email' => 'first@example.test']);
    $target->forceFill(['last_sign_in_at' => now()->subHours(2)])->save();
    $inactive = User::factory()->create(['name' => 'Second Account']);
    $inactive->forceFill(['deactivated_at' => now()])->save();
    $this->withSession(usersLogin($reader))->actingAs($reader, 'web');
    $body = $this->getJson('/api/v1/users?q=FIRST&status=active&per_page=1')->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.id', (string) $target->id)->assertJsonPath('data.0.presence', 'unknown')
        ->assertJsonPath('can_manage', false)->assertJsonPath('can_assign', false)
        ->assertJsonPath('teams_enabled', app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace)->json();
    expect($body['data'][0])->not->toHaveKeys(['password', 'remember_token', 'two_factor_secret', 'session_payload', 'ip_address']);
    expect($body['stats']['inactive'])->toBe(1);
    $filterRole = usersRole('Filter Reader', ['users.view']);
    $target->assignRole($filterRole);
    $this->getJson('/api/v1/users?role_q=FILTER&role_id='.$filterRole->id)->assertOk()
        ->assertJsonPath('role_filters.0.id', (string) $filterRole->id)
        ->assertJsonPath('role_filters_truncated', false)->assertJsonPath('data.0.id', (string) $target->id);
    $this->getJson('/api/v1/users?status=inactive')->assertOk()->assertJsonPath('data.0.id', (string) $inactive->id);
    $sorted = $this->getJson('/api/v1/users?sort=last_sign_in&direction=desc')->assertOk()->json('data');
    expect($sorted[0]['id'])->toBe((string) $target->id);
    $this->getJson('/api/v1/users/'.$target->id)->assertOk()->assertJsonPath('user.id', (string) $target->id)
        ->assertJsonPath('user.security.passkey_count', 0)->assertJsonPath('assignable_app_roles', []);
    $this->getJson('/api/v1/users/01900000-0000-7000-8000-000000000001')->assertNotFound();
    $this->patchJson('/api/v1/users/'.$target->id.'/status', ['version' => 1, 'active' => false, 'reason' => 'Example'])->assertForbidden();
});

it('preserves exact detail projection, assignable roles and canonical UUID identity validation', function (): void {
    $this->getJson('/api/v1/users/01900000-0000-7000-8000-000000000000')->assertUnauthorized();
    $ordinary = usersActor();
    $this->actingAs($ordinary, 'web')->withSession(usersLogin($ordinary))->getJson('/api/v1/users/01900000-0000-7000-8000-000000000000')->assertForbidden();
    $actor = usersActor(['users.view', 'users.manage', 'users.assign', 'modules.view']);
    $target = User::factory()->create(['name' => 'Detail fixture', 'email' => 'detail-projection@example.test']);
    $assignable = usersRole('Detail eligible role', ['modules.view']);
    usersRole('Detail stronger role', ['modules.view', 'modules.manage']);
    usersRole('Detail protected role', [], 'super_admin');
    $archived = usersRole('Detail archived role', ['modules.view']);
    DB::table('roles')->whereNotNull('name_key')->where('id', $archived->id)->update(['archived_at' => now()]);
    $memberships = [];
    if (app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace) {
        $active = Team::create(['name' => 'Detail active team', 'active' => true]);
        $inactive = Team::create(['name' => 'Detail inactive team', 'active' => false]);
        $former = Team::create(['name' => 'Detail former team', 'active' => true]);
        TeamMembership::create(['team_id' => $active->id, 'user_id' => $target->id, 'active' => true, 'team_admin' => true]);
        TeamMembership::create(['team_id' => $inactive->id, 'user_id' => $target->id, 'active' => true, 'team_admin' => true]);
        TeamMembership::create(['team_id' => $former->id, 'user_id' => $target->id, 'active' => false, 'team_admin' => false]);
        $memberships = [['id' => $active->id, 'name' => $active->name, 'team_admin' => true]];
    }

    $this->actingAs($actor, 'web')->withSession(usersLogin($actor));
    foreach (['0', '0'.$target->id, '9223372036854775808', '999999999'] as $invalid) {
        $this->getJson('/api/v1/users/'.$invalid)->assertNotFound();
    }
    $row = $this->getJson('/api/v1/users?q='.urlencode($target->email))->assertOk()
        ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', (string) $target->id)->json('data.0');
    $actions = ['can_manage' => true, 'can_assign' => true, 'can_reset_totp' => false, 'can_remove_passkeys' => false];
    $this->getJson('/api/v1/users/'.$target->id)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
        ->assertExactJson([
            'user' => [...$row, ...$actions, 'memberships' => $memberships, 'security' => ['mfa_enrolled' => false, 'passkey_count' => 0]],
            ...$actions,
            'assignable_app_roles' => [['id' => (string) $assignable->id, 'name' => 'Detail eligible role']],
        ]);
    $this->getJson('/api/v1/users/'.$actor->id)->assertOk()->assertJsonPath('can_manage', false)
        ->assertJsonPath('can_assign', false)->assertJsonPath('assignable_app_roles', []);
});

it('preserves directory validation precedence and clamped literal filters', function (): void {
    $invalid = '/api/v1/users?page=0&sort=unknown&per_page=101';
    $this->getJson($invalid)->assertUnauthorized();
    $ordinary = usersActor();
    $this->actingAs($ordinary, 'web')->withSession(usersLogin($ordinary))->getJson($invalid)->assertForbidden();
    $reader = usersActor(['users.view']);
    $this->actingAs($reader, 'web')->withSession(usersLogin($reader));
    $this->getJson($invalid)->assertUnprocessable()->assertJsonValidationErrors(['page', 'sort', 'per_page']);

    $role = usersRole('Literal 100% Reader', []);
    usersRole('Literal 100X Reader', []);
    $archived = usersRole('Archived 100% Reader', []);
    DB::table('roles')->whereNotNull('name_key')->where('id', $archived->id)->update(['archived_at' => now()]);
    $target = User::factory()->create(['name' => 'Directory filter target']);
    $target->assignRole($role);

    $this->getJson('/api/v1/users?page=999&per_page=1&role_id='.$role->id.'&role_q=%25')
        ->assertOk()->assertHeader('Cache-Control', 'no-store, private')
        ->assertJsonPath('meta', ['current_page' => 1, 'per_page' => 1, 'total' => 1, 'last_page' => 1])
        ->assertJsonPath('data.0.id', (string) $target->id)
        ->assertJsonPath('role_filters', [['id' => (string) $role->id, 'name' => 'Literal 100% Reader']])
        ->assertJsonPath('role_filters_truncated', false)
        ->assertJsonPath('stats.total', User::query()->count());

    $this->getJson('/api/v1/users?q=nonexistent-directory-filter&page=999&per_page=1')->assertOk()
        ->assertJsonPath('meta', ['current_page' => 1, 'per_page' => 1, 'total' => 0, 'last_page' => 1])
        ->assertJsonPath('data', []);
});

it('preserves app role mutation validation and proof precedence, including unchanged assignments', function (): void {
    $this->patchJson('/api/v1/users/01900000-0000-7000-8000-000000000000/app-roles', ['unexpected' => true])->assertUnauthorized();
    $reader = usersActor(['users.view']);
    $this->actingAs($reader, 'web')->withSession(usersLogin($reader))
        ->patchJson('/api/v1/users/01900000-0000-7000-8000-000000000000/app-roles', ['unexpected' => true])->assertForbidden();
    $actor = usersActor(['users.view', 'users.assign']);
    $target = User::factory()->create();
    $url = '/api/v1/users/'.$target->id.'/app-roles';
    $body = ['version' => 1, 'role_ids' => []];
    $this->actingAs($actor, 'web')->withSession(usersLogin($actor));
    $this->patchJson('/api/v1/users/0/app-roles', ['unexpected' => true])->assertNotFound();
    $this->patchJson($url, [...$body, 'version' => 0, 'unexpected' => true])->assertUnprocessable()
        ->assertJsonValidationErrors('request')->assertJsonMissingPath('errors.version');
    $this->patchJson($url, [...$body, 'role_ids' => ['1', '1']])->assertUnprocessable()->assertJsonValidationErrors(['role_ids.0', 'role_ids.1']);
    $this->patchJson('/api/v1/users/01900000-0000-7000-8000-000000000001/app-roles', $body)->assertStatus(423);
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/01900000-0000-7000-8000-000000000001/app-roles', $body)->assertNotFound();
    $this->patchJson($url, [...$body, 'version' => 2])->assertConflict();
    $this->patchJson($url, [...$body, 'role_ids' => ['9223372036854775808']])->assertNotFound();
    $this->patchJson($url, $body)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('user.access_revision', 1);
    $this->patchJson($url, $body)->assertStatus(423);
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(0);
    expect($target->fresh()->access_revision)->toBe(1);
});

it('preserves account status validation and proof precedence, including unchanged status', function (): void {
    $reader = usersActor(['users.view']);
    $this->actingAs($reader, 'web')->withSession(usersLogin($reader))
        ->patchJson('/api/v1/users/01900000-0000-7000-8000-000000000000/status', ['unexpected' => true])->assertForbidden();
    $actor = usersActor(['users.view', 'users.manage']);
    $target = User::factory()->create();
    $url = '/api/v1/users/'.$target->id.'/status';
    $body = ['version' => 1, 'active' => true, 'reason' => 'No change fixture'];
    $this->actingAs($actor, 'web')->withSession(usersLogin($actor));
    $this->patchJson('/api/v1/users/0/status', ['unexpected' => true])->assertNotFound();
    $this->patchJson($url, [...$body, 'version' => 0, 'unexpected' => true])->assertUnprocessable()
        ->assertJsonValidationErrors('request')->assertJsonMissingPath('errors.version');
    $this->patchJson($url, [...$body, 'active' => 'true'])->assertUnprocessable()->assertJsonValidationErrors('active');
    $this->patchJson($url, [...$body, 'reason' => ' '])->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->patchJson('/api/v1/users/01900000-0000-7000-8000-000000000001/status', $body)->assertStatus(423);
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/01900000-0000-7000-8000-000000000001/status', $body)->assertNotFound();
    $this->patchJson($url, [...$body, 'version' => 2])->assertConflict();
    $this->patchJson($url, $body)->assertOk()->assertJsonPath('user.access_revision', 1)->assertJsonPath('user.status', 'active');
    $this->patchJson($url, $body)->assertStatus(423);
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
    expect($target->fresh()->isActive())->toBeTrue();
});

it('assigns app roles only through fresh delegated versioned changes and denies protected target operations', function (): void {
    $actor = usersActor(['users.view', 'users.assign', 'modules.view']);
    $target = User::factory()->create();
    $role = usersRole('Module Reader', ['modules.view']);
    $protected = usersRole('Protected Example', [], 'super_admin');
    $protectedTarget = User::factory()->create();
    $protectedTarget->assignRole($protected);
    $url = '/api/v1/users/'.$target->id.'/app-roles';
    $payload = ['version' => 1, 'role_ids' => [(string) $role->id]];
    $this->withSession(usersLogin($actor))->actingAs($actor, 'web')->patchJson($url, $payload)->assertStatus(423);
    $this->withSession(usersLogin($actor, true))->patchJson($url, $payload)->assertOk()->assertJsonPath('user.access_revision', 2);
    expect($target->fresh()->hasRole($role))->toBeTrue();
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(1);
    $this->withSession(usersLogin($actor, true))->patchJson($url, $payload)->assertConflict();
    $this->withSession(usersLogin($actor, true))->patchJson($url, ['version' => 2, 'role_ids' => [(string) $role->id, (string) $protected->id]])->assertForbidden();
    $this->getJson('/api/v1/users/'.$protectedTarget->id)->assertOk()->assertJsonPath('can_assign', false)->assertJsonPath('assignable_app_roles', []);
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/'.$protectedTarget->id.'/app-roles', ['version' => 1, 'role_ids' => [(string) $protected->id, (string) $role->id]])->assertForbidden();
    expect($protectedTarget->fresh()->hasRole($protected))->toBeTrue();
    $this->withSession(usersLogin($actor, true))->patchJson($url, ['version' => 2, 'role_ids' => []])->assertOk()->assertJsonPath('user.access_revision', 3);
    expect($target->fresh()->hasRole($role))->toBeFalse();
    expect(DB::table('activity_log')->where('log_name', 'role')->count())->toBe(2);
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/'.$actor->id.'/app-roles', ['version' => 1, 'role_ids' => [(string) $role->id]])->assertForbidden();
    $unverified = User::factory()->unverified()->create();
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/'.$unverified->id.'/app-roles', ['version' => 1, 'role_ids' => [(string) $role->id]])->assertConflict();
    $strong = usersRole('Privileged Reader', ['modules.view', 'modules.manage']);
    $this->withSession(usersLogin($actor, true))->patchJson($url, ['version' => 3, 'role_ids' => [(string) $strong->id]])->assertForbidden();
    expect($target->fresh()->hasRole($strong))->toBeFalse();
});

it('deactivates and explicitly reactivates eligible accounts, revokes only target sessions, and records audit reasons', function (): void {
    $actor = usersActor(['users.view', 'users.manage']);
    $target = usersActor();
    $other = usersActor();
    foreach ([['target-session', $target], ['other-session', $other]] as [$id, $account]) {
        DB::table('sessions')->insert(['id' => $id, 'user_id' => $account->id, 'payload' => 'fixture', 'last_activity' => now()->timestamp]);
    }
    $oldFingerprint = app(PortalSession::class)->credentialFingerprint($target);
    $url = '/api/v1/users/'.$target->id.'/status';
    $payload = ['version' => 1, 'active' => false, 'reason' => 'Authorized fixture deactivation'];
    $this->withSession(usersLogin($actor))->actingAs($actor, 'web')->patchJson($url, $payload)->assertStatus(423);
    $this->withSession(usersLogin($actor, true))->patchJson($url, $payload)->assertOk()->assertJsonPath('user.status', 'inactive')->assertJsonPath('user.access_revision', 2);
    $this->assertDatabaseMissing('sessions', ['id' => 'target-session']);
    $this->assertDatabaseHas('sessions', ['id' => 'other-session']);
    $activity = Activity::query()->where('log_name', 'user')->where('causer_id', $actor->id)->where('target_ref', (string) $target->id)->where('event', 'account_deactivated')->sole();
    expect(Crypt::decryptString($activity->getProperty('reason_ciphertext')))->toBe($payload['reason']);
    expect(app(PortalSession::class)->credentialFingerprint($target->fresh()))->not->toBe($oldFingerprint);
    expect($target->fresh()->hasPermissionTo(PortalSession::ENTRY_PERMISSION))->toBeTrue();
    $this->withSession(usersLogin($actor, true))->patchJson($url, ['version' => 2, 'active' => true, 'reason' => 'Authorized fixture reactivation'])->assertOk()->assertJsonPath('user.status', 'active')->assertJsonPath('user.access_revision', 3);
    $this->withSession(usersLogin($actor, true))->postJson('/api/v1/users/'.$target->id.'/revoke-sessions', ['version' => 3, 'reason' => 'Explicit session reset'])->assertOk()->assertJsonPath('user.access_revision', 4);
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(3);
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/'.$actor->id.'/status', $payload)->assertForbidden();
    $higher = usersActor(['roles.view', 'roles.manage']);
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/'.$higher->id.'/status', $payload)->assertForbidden();
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(3);
});

it('preserves session revocation validation, proof, target version and one-use verification', function (): void {
    $reader = usersActor(['users.view']);
    $this->actingAs($reader, 'web')->withSession(usersLogin($reader))
        ->postJson('/api/v1/users/01900000-0000-7000-8000-000000000000/revoke-sessions', ['unexpected' => true])->assertForbidden();
    $actor = usersActor(['users.view', 'users.manage']);
    $target = User::factory()->create();
    $url = '/api/v1/users/'.$target->id.'/revoke-sessions';
    $body = ['version' => 1, 'reason' => '  Session audit fixture  '];
    $this->actingAs($actor, 'web')->withSession(usersLogin($actor));
    $this->postJson('/api/v1/users/0/revoke-sessions', ['unexpected' => true])->assertNotFound();
    $this->postJson($url, [...$body, 'version' => 0, 'unexpected' => true])->assertUnprocessable()
        ->assertJsonValidationErrors('request')->assertJsonMissingPath('errors.version');
    $this->postJson('/api/v1/users/01900000-0000-7000-8000-000000000001/revoke-sessions', $body)->assertStatus(423);
    $this->withSession(usersLogin($actor, true))->postJson('/api/v1/users/01900000-0000-7000-8000-000000000001/revoke-sessions', $body)->assertNotFound();
    $this->postJson($url, [...$body, 'version' => 2])->assertConflict();
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
    $this->postJson($url, $body)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('user.access_revision', 2);
    $this->postJson($url, [...$body, 'version' => 2])->assertStatus(423);
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(1);
    $activity = Activity::query()->where('log_name', 'user')->where('causer_id', $actor->id)->where('target_ref', (string) $target->id)->where('event', 'account_sessions_revoked')->sole();
    expect(Crypt::decryptString($activity->getProperty('reason_ciphertext')))->toBe('Session audit fixture');
});

it('denies suspended identities and records actual completed password sign-in time only', function (): void {
    $target = User::factory()->create(['password' => Hash::make('fixture-password-123')]);
    $target->forceFill(['deactivated_at' => now()])->save();
    $login = ['identifier' => $target->email, 'password' => 'fixture-password-123'];
    $this->postJson('/api/v1/auth/login', $login)->assertUnprocessable();
    expect($target->fresh()->last_sign_in_at)->toBeNull();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
    $target->forceFill(['deactivated_at' => null])->save();
    $this->postJson('/api/v1/auth/login', $login)->assertOk();
    expect($target->fresh()->last_sign_in_at)->not->toBeNull();
    // A session established before suspension must not continue with old proof.
    $target->forceFill(['deactivated_at' => now()])->save();
    auth()->forgetGuards();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'guest');
});

it('preserves an eligible administrator for every active team on account deactivation', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team schema intentionally absent.');
    }
    $actor = usersActor(['users.view', 'users.manage']);
    $target = usersActor();
    $team = Team::create(['name' => 'Fixture Operations', 'active' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $target->id, 'active' => true, 'team_admin' => true]);
    $payload = ['version' => 1, 'active' => false, 'reason' => 'Fixture guard'];
    $this->withSession(usersLogin($actor, true))->actingAs($actor, 'web')->patchJson('/api/v1/users/'.$target->id.'/status', $payload)->assertConflict();
    expect($target->fresh()->isActive())->toBeTrue();
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
    $other = usersActor();
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $other->id, 'active' => true, 'team_admin' => true]);
    $this->withSession(usersLogin($actor, true))->patchJson('/api/v1/users/'.$target->id.'/status', $payload)->assertOk()->assertJsonPath('user.status', 'inactive');
});

it('supersedes only a matching pending app request after actual direct app entry grant', function (): void {
    if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::SingleWorkspace) {
        $this->markTestSkipped('App access requests are scoped to app-only installations.');
    }
    $actor = usersActor(['users.view', 'users.assign']);
    $target = User::factory()->create();
    $other = User::factory()->create();
    $role = usersRole('Portal Member', [PortalSession::ENTRY_PERMISSION]);
    $pending = (string) Str::uuid7();
    $otherPending = (string) Str::uuid7();
    foreach ([[$pending, $target], [$otherPending, $other]] as [$id, $user]) {
        DB::table('access_requests')->insert(['id' => $id, 'user_id' => $user->id, 'pending_user_id' => $user->id,
            'scope' => 'app', 'state' => 'pending', 'version' => 1, 'created_at' => now(), 'updated_at' => now()]);
    }
    $this->withSession(usersLogin($actor, true))->actingAs($actor, 'web')->patchJson('/api/v1/users/'.$target->id.'/app-roles', [
        'version' => 1, 'role_ids' => [(string) $role->id],
    ])->assertOk();
    $this->assertDatabaseHas('access_requests', ['id' => $pending, 'state' => 'superseded', 'pending_user_id' => null, 'version' => 2]);
    $this->assertDatabaseHas('access_requests', ['id' => $otherPending, 'state' => 'pending', 'version' => 1]);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'request', 'target_ref' => $pending, 'event' => 'superseded', 'causer_id' => $actor->id]);
});

it('projects exact row shortcut authority without granting broader access', function (): void {
    $actor = usersActor(['users.view', 'users.manage', 'users.assign']);
    $allowed = User::factory()->create();
    $denied = usersActor(['modules.view']);
    $protected = User::factory()->create();
    $protected->assignRole(usersRole('Protected fixture', ['users.view'], 'super_admin'));
    $rows = $this->withSession(usersLogin($actor))->actingAs($actor, 'web')->getJson('/api/v1/users?per_page=100')->assertOk()->json('data');
    $byId = collect($rows)->keyBy('id');
    foreach ([$actor, $allowed, $denied, $protected] as $target) {
        $detail = $this->getJson('/api/v1/users/'.$target->id)->assertOk();
        $row = $byId->get((string) $target->id);
        expect($row['can_manage'])->toBe($detail->json('can_manage'));
        expect($row['can_assign'])->toBe($detail->json('can_assign'));
    }
    expect($byId->get((string) $allowed->id)['can_manage'])->toBeTrue();
    expect($byId->get((string) $allowed->id)['can_assign'])->toBeTrue();
    foreach ([$actor, $denied, $protected] as $target) {
        expect($byId->get((string) $target->id)['can_manage'])->toBeFalse();
        expect($byId->get((string) $target->id)['can_assign'])->toBeFalse();
    }
});

it('keeps an independently enrolled authentication factor during authorized recovery', function (): void {
    setRuntimeFixture('authentication', ['passkeys_enabled' => true]);
    config(['portal.passkeys_capable' => true, 'app.url' => 'https://portal.example.test',
        'passkeys.relying_party_id' => 'portal.example.test', 'passkeys.allowed_origins' => ['https://portal.example.test']]);
    $actor = usersActor(['users.view', 'users.security.recover']);
    $target = User::factory()->create([
        'two_factor_secret' => encrypt('synthetic-totp-factor'),
        'two_factor_recovery_codes' => encrypt(json_encode(['synthetic-recovery-code'])),
        'two_factor_confirmed_at' => now(),
    ]);
    $target->passkeys()->create(['name' => 'Synthetic enrolled passkey', 'credential_id' => Str::random(32), 'credential' => []]);
    $this->withSession(usersLogin($actor))->actingAs($actor, 'web');
    $this->getJson('/api/v1/users/'.$target->id)->assertOk()->assertJsonPath('can_reset_totp', true)->assertJsonPath('can_remove_passkeys', true);
    $this->getJson('/api/v1/users?q='.urlencode($target->email))->assertOk()->assertJsonPath('data.0.can_reset_totp', true)->assertJsonPath('data.0.can_remove_passkeys', true);
    $this->postJson('/api/v1/users/'.$target->id.'/reset-authenticator', [
        'version' => 1, 'reason' => 'Synthetic recovery fixture', 'current_password' => 'password',
    ])->assertOk()->assertJsonPath('user.security.mfa_enrolled', false)->assertJsonPath('user.security.passkey_count', 1)
        ->assertJsonPath('can_remove_passkeys', false)->assertJsonPath('user.access_revision', 2);
    expect($target->fresh()->passkey_factor_required)->toBeTrue();
    expect($target->fresh()->two_factor_recovery_codes)->toBeNull();
    $activity = Activity::query()->where('log_name', 'user')->where('causer_id', $actor->id)->where('target_ref', (string) $target->id)->where('event', 'account_authenticator_reset')->sole();
    expect(Crypt::decryptString($activity->getProperty('reason_ciphertext')))->toBe('Synthetic recovery fixture');
    $this->assertDatabaseHas('account_notices', ['user_id' => $target->id, 'type' => 'account.authenticator_reset_by_admin']);
    $this->postJson('/api/v1/users/'.$target->id.'/remove-passkeys', [
        'version' => 2, 'reason' => 'Synthetic recovery fixture', 'current_password' => 'password',
    ])->assertConflict();
    expect($target->passkeys()->count())->toBe(1);
});

it('preserves recovery permission for a canonical route identity and strict request shape', function (): void {
    $reader = usersActor(['users.view', 'users.manage']);
    $this->actingAs($reader, 'web')->withSession(usersLogin($reader))
        ->postJson('/api/v1/users/01900000-0000-7000-8000-000000000000/remove-passkeys?unexpected=1', ['unexpected' => true])->assertForbidden();
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
    $this->assertDatabaseCount('account_notices', 0);
});

it('preserves recovery rejects legacy numeric identity and enforces strict request shape within throttle budget', function (): void {
    $actor = usersActor(['users.view', 'users.security.recover']);
    $target = User::factory()->create();
    $url = '/api/v1/users/'.$target->id.'/remove-passkeys';
    $this->actingAs($actor, 'web')->withSession(usersLogin($actor));
    $this->postJson('/api/v1/users/0/remove-passkeys?unexpected=1', ['unexpected' => true])->assertNotFound();
    $this->post($url, ['unexpected' => true], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonMissingPath('errors.request');
    $this->postJson($url.'?unexpected=1', ['unexpected' => true])->assertUnprocessable()->assertJsonMissingPath('errors.request');
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
    $this->assertDatabaseCount('account_notices', 0);
});

it('preserves recovery unknown-field and operator proof checks before target lookup', function (): void {
    $actor = usersActor(['users.view', 'users.security.recover']);
    $url = '/api/v1/users/01900000-0000-7000-8000-000000000001/reset-authenticator';
    $body = ['version' => 1, 'reason' => 'Synthetic support request', 'current_password' => 'password'];
    $this->actingAs($actor, 'web')->withSession(usersLogin($actor));
    $this->postJson($url, [...$body, 'version' => 0, 'unexpected' => true])->assertUnprocessable()
        ->assertJsonValidationErrors('request')->assertJsonMissingPath('errors.version');
    $this->postJson($url, [...$body, 'current_password' => 'wrong-fixture-password'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
    $this->postJson($url, $body)->assertNotFound();
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
    $this->assertDatabaseCount('account_notices', 0);
});

it('requires an operator password and preserves the enrolled authenticator during passkey recovery', function (): void {
    $actor = usersActor(['users.view', 'users.security.recover']);
    $target = User::factory()->create([
        'two_factor_secret' => encrypt('synthetic-factor'),
        'two_factor_recovery_codes' => encrypt(json_encode(['synthetic-recovery-code'])),
        'two_factor_confirmed_at' => now(),
    ]);
    $target->passkeys()->create(['name' => 'Synthetic enrolled passkey', 'credential_id' => Str::random(32), 'credential' => []]);
    $this->withSession(usersLogin($actor))->actingAs($actor, 'web')
        ->postJson('/api/v1/users/'.$target->id.'/remove-passkeys', ['version' => 1, 'reason' => 'Synthetic support request', 'current_password' => 'wrong-test-password'])
        ->assertUnprocessable()->assertJsonValidationErrors('current_password');
    expect($target->passkeys()->count())->toBe(1);
    $this->postJson('/api/v1/users/'.$target->id.'/remove-passkeys', ['version' => 1, 'reason' => 'Synthetic support request', 'current_password' => 'password'])
        ->assertOk()->assertJsonPath('user.security.mfa_enrolled', true)->assertJsonPath('user.security.passkey_count', 0)
        ->assertJsonPath('can_reset_totp', false);
    $this->assertDatabaseHas('account_notices', ['user_id' => $target->id, 'type' => 'account.passkeys_removed_by_admin']);
    expect($target->fresh()->auth_security_version)->toBeGreaterThan(0);
});

it('does not grant administrative security recovery from general user management permission', function (): void {
    $actor = usersActor(['users.view', 'users.manage']);
    $target = User::factory()->create();
    $this->withSession(usersLogin($actor))->actingAs($actor, 'web')->getJson('/api/v1/users/'.$target->id)
        ->assertOk()->assertJsonPath('can_reset_totp', false)->assertJsonPath('can_remove_passkeys', false);
    $this->postJson('/api/v1/users/'.$target->id.'/reset-authenticator', ['version' => 1, 'reason' => 'Synthetic support request', 'current_password' => 'password'])->assertForbidden();
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
});

it('keeps protected targets outside authorized security recovery', function (): void {
    $actor = usersActor(['users.view', 'users.security.recover']);
    $target = User::factory()->create([
        'two_factor_secret' => encrypt('synthetic-factor'),
        'two_factor_confirmed_at' => now(),
    ]);
    $target->passkeys()->create(['name' => 'Synthetic enrolled passkey', 'credential_id' => Str::random(32), 'credential' => []]);
    $target->assignRole(usersRole('Protected Security Fixture', [], 'super_admin'));
    $this->withSession(usersLogin($actor))->actingAs($actor, 'web')->getJson('/api/v1/users/'.$target->id)
        ->assertOk()->assertJsonPath('can_remove_passkeys', false);
    $this->postJson('/api/v1/users/'.$target->id.'/remove-passkeys', ['version' => 1, 'reason' => 'Synthetic support request', 'current_password' => 'password'])->assertForbidden();
    expect($target->passkeys()->count())->toBe(1);
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
});

it('requires a recorded reason for recovery and rejects outdated account versions', function (): void {
    $actor = usersActor(['users.view', 'users.security.recover']);
    $target = User::factory()->create(['access_revision' => 2]);
    $this->withSession(usersLogin($actor))->actingAs($actor, 'web');
    $this->postJson('/api/v1/users/'.$target->id.'/remove-passkeys', ['version' => 2, 'reason' => '  ', 'current_password' => 'password'])->assertUnprocessable()->assertJsonValidationErrors('reason');
    $this->postJson('/api/v1/users/'.$target->id.'/remove-passkeys', ['version' => 1, 'reason' => 'Synthetic support request', 'current_password' => 'password'])->assertConflict();
    expect(DB::table('activity_log')->where('log_name', 'user')->count())->toBe(0);
});
