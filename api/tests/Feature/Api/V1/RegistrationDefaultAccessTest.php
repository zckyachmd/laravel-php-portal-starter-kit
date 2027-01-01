<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Teams\TeamMembershipService;
use App\Support\Installation\ProductProfile;
use Illuminate\Contracts\Auth\StatefulGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

const DEFAULT_ACCESS_PATH = '/api/v1/settings/access-registration/default-access';
const DEFAULT_ACTIVATE_PATH = '/api/v1/access/default-assignment';
const DEFAULT_TEST_PASSWORD = 'synthetic-registration-password';

beforeEach(function (): void {
    setForceMfaFixture(false);
    Notification::fake();
});

function registrationOperator(bool $assign = true): User
{
    $actor = User::factory()->create(['password' => Hash::make(DEFAULT_TEST_PASSWORD)]);
    $permissions = [PortalSession::ENTRY_PERMISSION, 'settings.access.view', 'settings.access.manage', 'settings.authentication.view', 'settings.authentication.manage', 'users.view', 'users.invitations.manage', 'users.invitations.provision'];
    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        $permissions[] = 'teams.view';
        if ($assign) {
            $permissions[] = 'teams.members.manage';
        }
    } elseif ($assign) {
        $permissions[] = 'users.assign';
    }
    $actor->givePermissionTo($permissions);

    return $actor;
}

function registrationProof(User $actor, bool $fresh = true): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => $fresh ? now()->timestamp : null];
}

/** @return array{team:?Team,role:TeamRole|Role,unsafe:TeamRole|Role} */
function registrationTargets(User $actor): array
{
    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        $team = Team::create(['name' => 'Public starter team', 'description' => '', 'active' => true])->refresh();
        $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Ordinary', 'description' => '', 'active' => true]);
        $unsafe = TeamRole::create(['team_id' => $team->id, 'name' => 'Unsafe', 'description' => '', 'active' => true]);
        DB::table('team_role_permissions')->insert([
            ['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.members.view'],
            ['team_id' => $team->id, 'team_role_id' => $unsafe->id, 'permission_key' => 'team.join_codes.manage'],
        ]);
        DB::transaction(function () use ($team, $actor): void {
            AccessMutationLock::acquire();
            $service = app(TeamMembershipService::class);
            $member = $service->grantLocked($team, $actor, [], true);
            $service->recordChangeLocked($team, $actor, 'team.created', $team->id, ['initial_admin_membership_id' => $member->id]);
        });
        $actor->refresh();

        return compact('team', 'role', 'unsafe');
    }
    $team = null;
    $role = Role::create(['name' => 'Ordinary entry', 'guard_name' => 'web']);
    $role->syncPermissions([PortalSession::ENTRY_PERMISSION]);
    $unsafe = Role::create(['name' => 'Sensitive', 'guard_name' => 'web']);
    $unsafe->syncPermissions([PortalSession::ENTRY_PERMISSION, 'users.view']);
    foreach ([$role, $unsafe] as $entry) {
        DB::table('roles')->where('id', $entry->id)->update(['definition_version' => 1, 'name_key' => Str::lower($entry->name), 'version' => 1]);
    }

    return compact('team', 'role', 'unsafe');
}

function defaultAccessInput(?Team $team, TeamRole|Role $role, int $version = 1): array
{
    return ['enabled' => true, 'version' => $version, 'team_id' => $team?->id, 'role_ids' => [(string) $role->id]];
}

function defaultAccountData(string $name): array
{
    return ['name' => $name, 'email' => Str::slug($name).'@example.test', 'password' => DEFAULT_TEST_PASSWORD, 'password_confirmation' => DEFAULT_TEST_PASSWORD];
}

function defaultAccount(string $name): User
{
    return User::where('email', defaultAccountData($name)['email'])->sole();
}

function defaultVerify(User $user): void
{
    $user->markEmailAsVerified();
    auth()->forgetGuards();
}

function expectOrdinaryDefault(User $user, ?Team $team, TeamRole|Role $role): void
{
    $user->refresh();
    if ($team !== null) {
        expect($user->getAllPermissions()->isEmpty())->toBeTrue();
        $membership = DB::table('team_memberships')->where('team_id', $team->id)->where('user_id', $user->id)->sole();
        expect((bool) $membership->active)->toBeTrue()->and((bool) $membership->team_admin)->toBeFalse();
        expect(DB::table('team_role_assignments')->where('membership_id', $membership->id)->pluck('team_role_id')->all())->toBe([$role->id]);
    } else {
        expect($user->getAllPermissions()->pluck('name')->all())->toBe([PortalSession::ENTRY_PERMISSION]);
        expect($user->roles()->pluck('roles.id')->map(fn ($id) => (string) $id)->all())->toBe([(string) $role->id]);
    }
}

it('defaults off and requires exact assignment authority, fresh proof and ordinary target selection before any policy is written', function (): void {
    $old = User::factory()->create();
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role, 'unsafe' => $unsafe] = registrationTargets($issuer);
    $limited = registrationOperator(false);
    $this->actingAs($limited, 'web')->withSession(registrationProof($limited))->getJson(DEFAULT_ACCESS_PATH)->assertOk()->assertJsonPath('enabled', false)->assertJsonPath('can_manage', false);
    $this->getJson(DEFAULT_ACCESS_PATH.'/targets')->assertForbidden();
    $this->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertForbidden();
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer, false));
    $this->getJson(DEFAULT_ACCESS_PATH)->assertOk()->assertJsonPath('enabled', false)->assertJsonPath('version', 1)->assertJsonPath('can_manage', true);
    $targetPath = DEFAULT_ACCESS_PATH.'/targets'.($team === null ? '' : '?team_id='.$team->id);
    $this->getJson($targetPath)->assertOk()->assertJsonCount(1, 'items')->assertJsonPath('items.0.id', (string) $role->id);
    $this->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertStatus(423);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => DEFAULT_TEST_PASSWORD])->assertCreated();
    $this->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $unsafe))->assertUnprocessable();
    $this->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role, 2))->assertConflict();
    $this->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertOk()->assertJsonPath('enabled', true)->assertJsonPath('version', 2)->assertJsonPath('stale', false)->assertJsonPath('roles.0.id', (string) $role->id);
    $this->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role, 2))
        ->assertOk()->assertJsonPath('version', 2);
    $this->assertDatabaseCount('registration_access_intents', 0);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'settings_runtime', 'revision_domain' => 'authentication', 'revision' => 2]);
    expect($old->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
});

it('grants exactly one ordinary new public registration only after verification; repeated and later registrations remain one-use', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    foreach (['First default', 'Second default'] as $name) {
        $this->postJson('/api/v1/auth/register', defaultAccountData($name))->assertCreated();
        $user = defaultAccount($name);
        $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'verification_required')->assertJsonPath('user.id', (string) $user->id);
        $this->assertDatabaseHas('registration_access_intents', ['user_id' => $user->id, 'state' => 'pending']);
        $this->postJson(DEFAULT_ACTIVATE_PATH)->assertForbidden();
        expect($user->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
        if ($team !== null) {
            $this->assertDatabaseMissing('team_memberships', ['user_id' => $user->id, 'team_id' => $team->id]);
        }
        defaultVerify($user);
        $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required')->assertJsonPath('default_access_pending', true);
        $this->postJson(DEFAULT_ACTIVATE_PATH, ['role_ids' => [(string) $role->id]])->assertUnprocessable();
        $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
        expectOrdinaryDefault($user, $team, $role);
        $this->getJson('/api/v1/auth/session')->assertJsonPath('state', $team === null ? 'authenticated' : 'team_workspace')->assertJsonMissingPath('default_access_pending');
        $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
        $this->assertDatabaseHas('registration_access_intents', ['user_id' => $user->id, 'state' => 'granted', 'resolution' => 'approved_default']);
        $this->postJson('/api/v1/auth/logout')->assertNoContent();
        auth()->forgetGuards();
        app()->forgetInstance(StatefulGuard::class);
    }
    $this->assertDatabaseCount('registration_access_intents', 2);
});

it('enforces target-specific prospective MFA before grant using existing enrollment and recovery acknowledgment', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $rule = $team === null
        ? ['kind' => 'app_role', 'app_role_id' => (string) $role->id, 'team_id' => null, 'team_role_id' => null]
        : ['kind' => 'team_role', 'app_role_id' => null, 'team_id' => $team->id, 'team_role_id' => $role->id];
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1, 'rules' => [$rule]])->assertOk();
    $this->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role, 2))->assertOk()->assertJsonPath('requires_mfa', true);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/register', defaultAccountData('Prospective MFA'))->assertCreated();
    $user = defaultAccount('Prospective MFA');
    defaultVerify($user);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_enrollment_required')->assertJsonPath('mfa_required', true);
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertForbidden();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => DEFAULT_TEST_PASSWORD])->assertCreated();
    $this->postJson('/api/v1/auth/user/two-factor-authentication')->assertOk();
    $secret = $this->getJson('/api/v1/auth/user/two-factor-secret-key')->assertOk()->json('secretKey');
    $this->postJson('/api/v1/auth/user/confirmed-two-factor-authentication', ['code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'mfa_recovery_required');
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertForbidden();
    $this->getJson('/api/v1/auth/user/two-factor-recovery-codes')->assertOk()->assertJsonCount(8);
    $this->postJson('/api/v1/auth/user/two-factor-recovery-codes/acknowledge')->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    expectOrdinaryDefault($user, $team, $role);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', $team === null ? 'authenticated' : 'team_workspace')->assertJsonPath('mfa_required', true);
});

it('does not revive pending intents after a config change and never retroactively assigns existing accounts', function (): void {
    $old = User::factory()->create(['password' => Hash::make(DEFAULT_TEST_PASSWORD)]);
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/register', defaultAccountData('Pending default'))->assertCreated();
    $user = defaultAccount('Pending default');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, ['enabled' => false, 'version' => 2, 'team_id' => null, 'role_ids' => []])->assertOk();
    $this->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role, 3))->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    defaultVerify($user);
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => DEFAULT_TEST_PASSWORD])->assertOk();
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    $this->assertDatabaseHas('registration_access_intents', ['user_id' => $user->id, 'state' => 'skipped', 'resolution' => 'stale_policy']);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required')->assertJsonMissingPath('default_access_pending');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/login', ['identifier' => $old->email, 'password' => DEFAULT_TEST_PASSWORD])->assertOk();
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $this->assertDatabaseMissing('registration_access_intents', ['user_id' => $old->id]);
});

it('retires stale issuer or edited role definitions rather than granting, with a normalized reason', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/register', defaultAccountData('Stale definition'))->assertCreated();
    $user = defaultAccount('Stale definition');
    // Simulate an authorized definition revision in synthetic fixture.
    DB::table($team === null ? 'roles' : 'team_roles')->where('id', $role->id)->increment('definition_version');
    defaultVerify($user);
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    $intent = DB::table('registration_access_intents')->where('user_id', $user->id)->sole();
    expect($intent->state)->toBe('skipped');
    $this->assertDatabaseHas('activity_log', ['log_name' => 'default_access', 'target_ref' => $intent->id, 'event' => 'skipped_stale_policy', 'causer_id' => null]);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $issuer->givePermissionTo('audit.view');
    $issuer->refresh();
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer));
    $history = $this->getJson('/api/v1/operations/logs/audit?scope=app&action=default_access.skipped_stale_policy')->assertOk()
        ->assertJsonPath('data.0.target.label', 'Registration default access')
        ->assertJsonPath('data.0.actor.kind', 'system')->json();
    expect(json_encode($history))->not->toContain($user->name, $user->email);

});

it('preserves the separate invitation enrollment workflow while default public access is enabled', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertOk();
    $inviteRole = Role::create(['name' => 'Exact invited account', 'guard_name' => 'web']);
    $inviteRole->syncPermissions([PortalSession::ENTRY_PERMISSION]);
    DB::table('roles')->where('id', $inviteRole->id)->update(['definition_version' => 1, 'name_key' => 'exact invited account', 'version' => 1]);
    $input = defaultAccountData('Invite only');
    $receipt = $this->withSession(registrationProof($issuer))->postJson('/api/v1/users/invitations', [
        'recipient_kind' => 'new_account', 'recipient_email' => $input['email'], 'role_id' => (string) $inviteRole->id,
        'role_definition_version' => 1, 'delivery_method' => 'manual_code', 'expires_in_hours' => 72,
    ])->assertCreated()->json();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->postJson('/api/v1/invitations/register', $input)->assertCreated();
    $user = defaultAccount('Invite only');
    $this->assertDatabaseMissing('registration_access_intents', ['user_id' => $user->id]);
    defaultVerify($user);
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
});

it('retires pending intents when issuer loses assignment authority or recipient had other access changes', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertOk();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/auth/register', defaultAccountData('Lost issuer'))->assertCreated();
    $user = defaultAccount('Lost issuer');
    $issuer->revokePermissionTo($team === null ? 'users.assign' : 'teams.members.manage');
    defaultVerify($user);
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    $this->assertDatabaseHas('registration_access_intents', ['user_id' => $user->id, 'state' => 'skipped', 'resolution' => 'stale_policy']);
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
});

it('keeps the canonical default selection ordered, hides it from a nonmanager and detects a stale role without rewriting policy', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    if ($team === null) {
        $second = Role::create(['name' => 'Ordinary second entry', 'guard_name' => 'web']);
        $second->syncPermissions([PortalSession::ENTRY_PERMISSION]);
        DB::table('roles')->where('id', $second->id)->update(['definition_version' => 1, 'name_key' => Str::lower($second->name), 'version' => 1]);
    } else {
        $second = TeamRole::create(['team_id' => $team->id, 'name' => 'Ordinary second', 'description' => '', 'active' => true]);
    }
    $ids = [(string) $role->id, (string) $second->id];
    sort($ids);
    $input = [...defaultAccessInput($team, $role), 'role_ids' => array_reverse($ids)];
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, $input)->assertOk()->assertJsonPath('version', 2)->assertJsonPath('stale', false);
    $policy = DB::table('registration_access_defaults')->where('id', 1)->sole();
    expect(array_column(json_decode($policy->role_snapshot, true), 'id'))->toBe($ids);
    $this->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, [...$input, 'version' => 2, 'role_ids' => $ids])->assertOk()->assertJsonPath('version', 2)->assertJsonPath('stale', false);
    $this->assertDatabaseHas('registration_access_defaults', ['id' => 1, 'generation' => $policy->generation]);
    expect(DB::table('registration_access_defaults')->where('id', 1)->value('role_snapshot'))->toBe($policy->role_snapshot);
    $limited = registrationOperator(false);
    $this->actingAs($limited, 'web')->withSession(registrationProof($limited))->getJson(DEFAULT_ACCESS_PATH)->assertOk()->assertJsonPath('enabled', true)->assertJsonPath('can_manage', false)->assertJsonPath('team_id', null)->assertJsonPath('roles', []);
    DB::table($team === null ? 'roles' : 'team_roles')->where('id', $role->id)->increment('definition_version');
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->getJson(DEFAULT_ACCESS_PATH)->assertOk()->assertJsonPath('version', 2)->assertJsonPath('stale', true)->assertJsonPath('roles.0.id', $ids[0])->assertJsonPath('roles.1.id', $ids[1]);
    $this->assertDatabaseHas('registration_access_defaults', ['id' => 1, 'generation' => $policy->generation]);
    expect(DB::table('registration_access_defaults')->where('id', 1)->value('role_snapshot'))->toBe($policy->role_snapshot);
    $this->assertDatabaseCount('registration_access_intents', 0);
});

it('returns only literal matching eligible targets in the selected installed scope with stable ordering', function (): void {
    $issuer = registrationOperator();
    ['team' => $team] = registrationTargets($issuer);
    $matches = [];
    foreach (['Literal_% Zulu', 'Literal_% Alpha', 'LiteralAX decoy'] as $name) {
        if ($team === null) {
            $record = Role::create(['name' => $name, 'guard_name' => 'web']);
            $record->syncPermissions([PortalSession::ENTRY_PERMISSION]);
            DB::table('roles')->where('id', $record->id)->update(['definition_version' => 1, 'name_key' => Str::lower($name), 'version' => 1]);
        } else {
            $record = TeamRole::create(['team_id' => $team->id, 'name' => $name, 'description' => '', 'active' => true]);
        }
        if (str_contains($name, '_%')) {
            $matches[$name] = ['id' => (string) $record->id, 'name' => $name, 'permissions' => $team === null ? [PortalSession::ENTRY_PERMISSION] : [], 'requires_mfa' => false];
        }
    }
    if ($team !== null) {
        $other = Team::create(['name' => 'Unrelated fixture team', 'active' => true]);
        TeamRole::create(['team_id' => $other->id, 'name' => 'Literal_% Other scope', 'description' => '', 'active' => true]);
    }
    ksort($matches);
    $query = http_build_query(['q' => ' LITERAL_% ', ...($team === null ? [] : ['team_id' => $team->id])]);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->getJson(DEFAULT_ACCESS_PATH.'/targets?'.$query)->assertOk()->assertExactJson(['items' => array_values($matches), 'truncated' => false]);
    $limited = registrationOperator(false);
    $this->actingAs($limited, 'web')->withSession(registrationProof($limited))->getJson(DEFAULT_ACCESS_PATH.'/targets?q[]=invalid')->assertForbidden();
    $this->assertDatabaseCount('registration_access_intents', 0);
    $this->assertDatabaseHas('registration_access_defaults', ['id' => 1, 'enabled' => false, 'generation' => 1]);
});

it('preserves manager validation and proof precedence and consumes proof only on committed default policy updates', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $input = defaultAccessInput($team, $role);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer, false))->patchJson(DEFAULT_ACCESS_PATH, ['enabled' => 'invalid'])->assertUnprocessable();
    $this->patchJson(DEFAULT_ACCESS_PATH, $input)->assertStatus(423);
    foreach ([now()->timestamp + 60, now()->timestamp - 300] as $timestamp) {
        $this->withSession([...registrationProof($issuer), 'auth.password_confirmed_at' => $timestamp])->patchJson(DEFAULT_ACCESS_PATH, $input)->assertStatus(423);
    }
    $this->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, [...$input, 'version' => 2])->assertConflict();
    $this->assertDatabaseHas('registration_access_defaults', ['id' => 1, 'enabled' => false, 'generation' => 1]);
    $this->patchJson(DEFAULT_ACCESS_PATH, $input)->assertOk()->assertJsonPath('enabled', true)->assertJsonPath('version', 2);
    $this->assertDatabaseHas('registration_access_defaults', ['id' => 1, 'enabled' => true, 'generation' => 2]);
    $this->assertDatabaseCount('registration_access_intents', 0);
});

it('consumes confirmation for a successful no-op default policy command without another revision or audit', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $input = defaultAccessInput($team, $role);
    $limited = registrationOperator(false);
    $this->actingAs($limited, 'web')->withSession(registrationProof($limited))->patchJson(DEFAULT_ACCESS_PATH, ['enabled' => 'invalid'])->assertForbidden();
    $before = DB::table('activity_log')->where('log_name', 'settings_runtime')->where('revision_domain', 'authentication')->count();
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, $input)->assertOk()->assertJsonPath('version', 2);
    $this->patchJson(DEFAULT_ACCESS_PATH, [...$input, 'version' => 2])->assertStatus(423);
    $this->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, [...$input, 'version' => 2])->assertOk()->assertJsonPath('version', 2);
    $this->patchJson(DEFAULT_ACCESS_PATH, [...$input, 'version' => 2])->assertStatus(423);
    $this->assertDatabaseHas('registration_access_defaults', ['id' => 1, 'enabled' => true, 'generation' => 2]);
    expect(DB::table('activity_log')->where('log_name', 'settings_runtime')->where('revision_domain', 'authentication')->count())->toBe($before + 1);
    $this->assertDatabaseCount('registration_access_intents', 0);
});

it('stamps a stale registration default only once and never revives it after a fresh policy selection', function (): void {
    $issuer = registrationOperator();
    ['team' => $team, 'role' => $role] = registrationTargets($issuer);
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role))->assertOk()->assertJsonPath('version', 2);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    DB::table($team === null ? 'roles' : 'team_roles')->where('id', $role->id)->increment('definition_version');
    $this->postJson('/api/v1/auth/register', defaultAccountData('Already stale selection'))->assertCreated();
    $user = defaultAccount('Already stale selection');
    $intent = DB::table('registration_access_intents')->where('user_id', $user->id)->sole();
    expect($intent->state)->toBe('skipped')->and($intent->resolution)->toBe('stale_policy');
    $this->assertDatabaseHas('activity_log', ['log_name' => 'default_access', 'target_ref' => $intent->id, 'event' => 'skipped_stale_policy', 'causer_id' => null]);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->actingAs($issuer, 'web')->withSession(registrationProof($issuer))->patchJson(DEFAULT_ACCESS_PATH, defaultAccessInput($team, $role, 2))->assertOk()->assertJsonPath('version', 3)->assertJsonPath('stale', false);
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    defaultVerify($user);
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => DEFAULT_TEST_PASSWORD])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required')->assertJsonMissingPath('default_access_pending');
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    $this->postJson(DEFAULT_ACTIVATE_PATH)->assertNoContent();
    $this->assertDatabaseHas('registration_access_intents', ['id' => $intent->id, 'user_id' => $user->id, 'state' => 'skipped', 'resolution' => 'stale_policy']);
    expect(DB::table('activity_log')->whereIn('log_name', ['invitation', 'request', 'default_access'])->where('target_ref', $intent->id)->count())->toBe(1);
    $this->assertDatabaseCount('registration_access_intents', 1);
    expect($user->fresh()->getAllPermissions()->isEmpty())->toBeTrue();
    if ($team !== null) {
        $this->assertDatabaseMissing('team_memberships', ['user_id' => $user->id, 'team_id' => $team->id]);
    }
});
