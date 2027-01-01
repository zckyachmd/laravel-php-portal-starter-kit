<?php

use App\Enums\Installation\TeamsMode;
use App\Models\User;
use App\Services\Auth\MfaPolicyRules;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Settings\AuthenticationSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

function mfaRuleOperator(): User
{
    $actor = User::factory()->create(['password' => Hash::make('rule-test-password')]);
    $actor->givePermissionTo([
        Permission::findOrCreate(PortalSession::ENTRY_PERMISSION, 'web'),
        Permission::findByName(AuthenticationSettings::VIEW, 'web'),
        Permission::findByName(AuthenticationSettings::MANAGE, 'web'),
    ]);

    return $actor;
}

function appRoleRule(Role $role): array
{
    return ['kind' => 'app_role', 'app_role_id' => (string) $role->id, 'team_id' => null, 'team_role_id' => null];
}

it('matches any actual app role independently of global force and rejects non-web, duplicate, and invalid team targets', function (): void {
    $path = '/api/v1/settings/authentication';
    $role = Role::create(['name' => 'Sensitive reviewer', 'guard_name' => 'web']);
    $otherRole = Role::create(['name' => 'Ordinary member', 'guard_name' => 'web']);
    $invalidRole = Role::create(['name' => 'Other guard only', 'guard_name' => 'api']);
    $actor = mfaRuleOperator();
    $member = User::factory()->create();
    $other = User::factory()->create();
    $member->assignRole($role);
    $other->assignRole($otherRole);
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'rule-test-password'])->assertOk();
    $this->getJson($path)->assertOk()->assertJsonCount(2, 'targets')->assertJsonPath('teams_mode', ProductProfile::teamsMode()->value)->assertJsonPath('rules', []);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'rule-test-password'])->assertCreated();
    $input = ['force_mfa' => false, 'version' => 1];
    $this->patchJson($path, [...$input, 'rules' => [appRoleRule($invalidRole)]])->assertUnprocessable();
    $rule = appRoleRule($role);
    $this->patchJson($path, [...$input, 'rules' => [$rule, $rule]])->assertUnprocessable();
    $team = ['kind' => 'team', 'app_role_id' => null, 'team_id' => (string) Str::uuid7(), 'team_role_id' => null];
    $this->patchJson($path, [...$input, 'rules' => [$team]])->assertUnprocessable();
    $this->patchJson($path, [...$input, 'rules' => [$rule]])->assertOk()->assertJsonPath('force_mfa', false)->assertJsonPath('version', 2)->assertJsonPath('rules', [$rule]);
    $this->assertDatabaseCount('mfa_rules', 1);
    $this->assertDatabaseHas('activity_log', ['log_name' => 'settings_runtime', 'revision_domain' => 'authentication', 'causer_id' => $actor->id, 'revision' => 2]);
    expect(app(MfaPolicyRules::class)->requires($member))->toBeTrue();
    expect(app(MfaPolicyRules::class)->requires($other))->toBeFalse();
    $other->assignRole($role);
    expect(app(MfaPolicyRules::class)->requires($other))->toBeTrue();
    $member->removeRole($role);
    expect(app(MfaPolicyRules::class)->requires($member))->toBeFalse();
    // The old revision cannot overwrite the new rule set.
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'rule-test-password'])->assertCreated();
    $this->patchJson($path, [...$input, 'rules' => []])->assertStatus(409);
    // Global-only updates preserve existing targeted rules.
    $this->patchJson($path, ['force_mfa' => true, 'version' => 2])->assertOk()->assertJsonPath('rules', [$rule])->assertJsonPath('version', 3);
    expect(app(MfaPolicyRules::class)->requires($member))->toBeTrue();
});

it('enforces newly targeted enrollment on the next real session check, without granting the role or bypassing an enrolled factor', function (): void {
    $role = Role::create(['name' => 'Protected operator', 'guard_name' => 'web']);
    $actor = mfaRuleOperator();
    $actor->assignRole($role);
    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'rule-test-password'])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'authenticated')->assertJsonPath('mfa_required', false);
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'rule-test-password'])->assertCreated();
    $this->patchJson('/api/v1/settings/authentication', ['force_mfa' => false, 'version' => 1, 'rules' => [appRoleRule($role)]])->assertOk();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('mfa_required', true)->assertJsonPath('state', 'mfa_enrollment_required')->assertJsonPath('capabilities', []);
    $this->getJson('/api/v1/settings/authentication')->assertForbidden();
    expect($actor->fresh()->roles()->count())->toBe(1);
});

it('matches exact active Team membership and same-team role only in a derived Teams-enabled installation', function (): void {
    if (app(InstallationProfile::class)->verify() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Requires a separate product source with TeamWorkspace enabled.');
    }

    $teamA = (string) Str::uuid7();
    $teamB = (string) Str::uuid7();
    $roleA = (string) Str::uuid7();
    $roleB = (string) Str::uuid7();
    $actor = mfaRuleOperator();
    $aMember = User::factory()->create();
    $aReviewer = User::factory()->create();
    $bReviewer = User::factory()->create();
    $inactive = User::factory()->create();
    foreach ([$teamA => 'Team A', $teamB => 'Team B'] as $id => $name) {
        DB::table('teams')->insert(['id' => $id, 'name' => $name, 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }
    foreach ([$roleA => $teamA, $roleB => $teamB] as $id => $team) {
        DB::table('team_roles')->insert(['id' => $id, 'team_id' => $team, 'name' => 'Reviewer', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    }
    foreach ([[$aMember, $teamA, null, true], [$aReviewer, $teamA, $roleA, true], [$bReviewer, $teamB, $roleB, true], [$inactive, $teamB, $roleB, false]] as [$user, $team, $role, $active]) {
        $membership = (string) Str::uuid7();
        DB::table('team_memberships')->insert(['id' => $membership, 'team_id' => $team, 'user_id' => $user->id, 'active' => $active, 'team_admin' => false, 'created_at' => now(), 'updated_at' => now()]);
        if ($role !== null) {
            DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team, 'membership_id' => $membership, 'team_role_id' => $role, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    $this->postJson('/api/v1/auth/login', ['identifier' => $actor->email, 'password' => 'rule-test-password'])->assertOk();
    $path = '/api/v1/settings/authentication';
    $this->getJson($path)->assertOk()->assertJsonPath('teams_mode', 'team_workspace')->assertJsonCount(4, 'targets');
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'rule-test-password'])->assertCreated();
    $rule = ['kind' => 'team_role', 'app_role_id' => null, 'team_id' => $teamA, 'team_role_id' => $roleA];
    $wrong = [...$rule, 'team_role_id' => $roleB];
    $this->patchJson($path, ['force_mfa' => false, 'version' => 1, 'rules' => [$wrong]])->assertUnprocessable();
    $this->patchJson($path, ['force_mfa' => false, 'version' => 1, 'rules' => [$rule]])->assertOk()->assertJsonPath('version', 2);
    $policy = app(MfaPolicyRules::class);
    expect($policy->requires($aReviewer))->toBeTrue()
        ->and($policy->requires($aMember))->toBeFalse()
        ->and($policy->requires($bReviewer))->toBeFalse();
    $this->postJson('/api/v1/auth/user/confirm-password', ['password' => 'rule-test-password'])->assertCreated();
    $teamRule = ['kind' => 'team', 'app_role_id' => null, 'team_id' => $teamB, 'team_role_id' => null];
    $this->patchJson($path, ['force_mfa' => false, 'version' => 2, 'rules' => [$rule, $teamRule]])->assertOk()->assertJsonPath('version', 3);
    expect($policy->requires($aReviewer))->toBeTrue()
        ->and($policy->requires($aMember))->toBeFalse()
        ->and($policy->requires($bReviewer))->toBeTrue()
        ->and($policy->requires($inactive))->toBeFalse();
    DB::table('team_roles')->where('id', $roleA)->update(['active' => false]);
    DB::table('teams')->where('id', $teamB)->update(['active' => false]);
    expect($policy->requires($aReviewer))->toBeFalse()
        ->and($policy->requires($bReviewer))->toBeFalse();
});
