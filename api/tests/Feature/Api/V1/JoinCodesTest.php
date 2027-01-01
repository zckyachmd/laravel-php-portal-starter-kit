<?php

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Access\JoinCodeEligibility;
use App\Services\Access\JoinCodeService;
use App\Services\Auth\PortalSession;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
    setRuntimeAuthFixture(['invitation_enabled' => true, 'registration_enabled' => true]);
});

function joinMode(): void
{
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        test()->markTestSkipped('Team workspace not installed.');
    }
}

function joinUser(array $permissions = [], array $attributes = []): User
{
    $user = User::factory()->create(['password' => Hash::make('synthetic-join-password'), ...$attributes]);
    $user->givePermissionTo($permissions);

    return $user;
}

function joinSession(User $user, bool $fresh = true): array
{
    return ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user), 'auth.password_confirmed_at' => $fresh ? now()->timestamp : null];
}

function joinTeamRole(Team $team, string $name = 'Reader', array $permissions = ['team.members.view']): TeamRole
{
    $role = TeamRole::create(['team_id' => $team->id, 'name' => $name, 'active' => true]);
    foreach ($permissions as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => $key]);
    }

    return $role;
}

function joinIssuer(): User
{
    return joinUser([PortalSession::ENTRY_PERMISSION, 'teams.view', 'teams.join_codes.manage']);
}

function joinInput(TeamRole $role, int $limit = 2, ?array $rule = null, array $extra = []): array
{
    return ['name' => 'Synthetic offer', 'role_id' => (string) $role->id, 'role_definition_version' => 1, 'expires_at' => now()->addDay()->utc()->format('Y-m-d\TH:i:s\Z'), 'join_limit' => $limit, 'eligibility' => $rule ?? ['match' => 'all', 'conditions' => [['type' => 'domain', 'value' => 'Example.Test', 'include_subdomains' => false]], 'groups' => []], ...$extra];
}

it('validates bounded AND OR conditions, wildcard anchoring and mandatory same-branch domain restrictions', function (): void {
    $rules = app(JoinCodeEligibility::class);
    $rule = $rules->normalize(['match' => 'any', 'conditions' => [['type' => 'exact_email', 'value' => 'Maya@Partner.Test']], 'groups' => [['match' => 'all', 'conditions' => [['type' => 'domain', 'value' => 'EXAMPLE.TEST', 'include_subdomains' => false], ['type' => 'local_prefix', 'value' => 'Employee-']]]]], 3);
    expect($rules->matches($rule, 'Employee-01@example.test'))->toBeTrue()
        ->and($rules->matches($rule, 'maya@partner.test'))->toBeTrue()
        ->and($rules->matches($rule, 'employee-01@notexample.test'))->toBeFalse()
        ->and($rules->matches($rule, 'employee-01@sub.example.test'))->toBeFalse()
        ->and($rules->matches($rule, 'employee-01@evil.test'))->toBeFalse();
    $pattern = $rules->normalize(['match' => 'all', 'conditions' => [['type' => 'email_pattern', 'value' => 'ab*bc@example.test']], 'groups' => []], 2);
    expect($rules->matches($pattern, 'abbc@example.test'))->toBeTrue()->and($rules->matches($pattern, 'abc@example.test'))->toBeFalse()->and($rules->matches($pattern, 'abbc@sub.example.test'))->toBeFalse();
    $domain = $rules->normalize(['match' => 'all', 'conditions' => [['type' => 'domain', 'value' => 'example.test', 'include_subdomains' => true]], 'groups' => []], 2);
    expect($rules->matches($domain, 'one@sub.example.test'))->toBeTrue()->and($rules->matches($domain, 'one@notexample.test'))->toBeFalse();
    foreach ([
        ['match' => 'any', 'conditions' => [['type' => 'domain', 'value' => 'example.test', 'include_subdomains' => false], ['type' => 'local_prefix', 'value' => 'employee-']], 'groups' => []],
        ['match' => 'all', 'conditions' => [], 'groups' => []],
        ['match' => 'all', 'conditions' => [['type' => 'email_pattern', 'value' => '**@example.test']], 'groups' => []],
        ['match' => 'all', 'conditions' => [['type' => 'email_pattern', 'value' => '*@example.test']], 'groups' => []],
        ['match' => 'all', 'conditions' => [['type' => 'domain', 'value' => '-bad.test', 'include_subdomains' => false]], 'groups' => []],
        ['match' => 'all', 'conditions' => [], 'groups' => [['match' => 'all', 'conditions' => [], 'groups' => []]]],
        ['match' => 'all', 'conditions' => [['type' => 'local_contains', 'value' => 'x']], 'groups' => []],
    ] as $invalid) {
        expect(fn () => $rules->normalize($invalid, 2))->toThrow(ValidationException::class);
    }
    $unrestricted = $rules->normalize(['match' => 'all', 'conditions' => [], 'groups' => []], 1);
    expect($rules->matches($unrestricted, 'one@example.test'))->toBeTrue()->and($rules->matches($unrestricted, 'not-an-email'))->toBeFalse();
});

it('issues one-time secret to explicitly authorized team manager and grants exactly one membership per verified redemption', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Join team', 'active' => true, 'access_requests_open' => true]);
    $other = Team::create(['name' => 'Other team', 'active' => true, 'access_requests_open' => true]);
    $role = joinTeamRole($team);
    $issuer = joinIssuer();
    $viewer = joinUser([PortalSession::ENTRY_PERMISSION, 'teams.view', 'teams.invitations.manage']);
    $first = joinUser([], ['email' => 'one@example.test']);
    $second = joinUser([], ['email' => 'two@example.test']);
    $third = joinUser([], ['email' => 'three@example.test']);
    $ineligible = joinUser([], ['email' => 'wrong@evil.test']);
    $base = '/api/v1/teams/'.$team->id.'/join-codes';
    $this->actingAs($viewer, 'web')->withSession(joinSession($viewer));
    $this->getJson($base)->assertForbidden();
    $this->getJson('/api/v1/teams/'.Str::uuid7().'/join-codes')->assertForbidden();
    $this->getJson('/api/v1/teams/'.$team->id)->assertJsonPath('capabilities.manage_join_codes', false);
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer, false));
    $this->getJson('/api/v1/teams/'.$team->id)->assertJsonPath('capabilities.manage_join_codes', true);
    $this->getJson($base.'/roles')->assertOk()->assertJsonPath('items.0.id', (string) $role->id);
    $this->postJson($base, joinInput($role))->assertStatus(423);
    $this->withSession(joinSession($issuer));
    $receipt = $this->postJson($base, joinInput($role))->assertCreated()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('join_code.remaining', 2)->json();
    $code = $receipt['manual_code'];
    $id = $receipt['join_code']['id'];
    expect($code)->toMatch('/^[A-Za-z0-9_-]{43}$/');
    expect(DB::table('team_join_codes')->where('id', $id)->value('token_digest'))->not->toBe($code);
    $list = $this->getJson($base.'?page=100')->assertOk()->assertJsonPath('current_page', 1)->assertJsonPath('data.0.state', 'active')->json();
    expect(json_encode($list))->not->toContain($code, 'token_digest', 'issuer_user_id');
    $this->getJson('/api/v1/teams/'.$other->id.'/join-codes')->assertOk()->assertJsonCount(0, 'data');
    $this->actingAs($first, 'web')->withSession(joinSession($first));
    $pending = $this->postJson('/api/v1/access/request', ['team_id' => $other->id])->assertCreated()->json('request.id');
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk()->assertJsonPath('invitation.kind', 'join_code')->assertJsonPath('invitation.team_name', 'Join team')->assertJsonPath('invitation.role_name', 'Reader');
    $this->assertDatabaseCount('team_memberships', 0);
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'team_workspace');
    $this->assertDatabaseHas('team_memberships', ['team_id' => $team->id, 'user_id' => $first->id, 'active' => true, 'team_admin' => false]);
    $this->assertDatabaseHas('access_requests', ['id' => $pending, 'state' => 'superseded', 'pending_user_id' => null]);
    $this->postJson('/api/v1/access/request', ['team_id' => $other->id])->assertForbidden();
    expect($first->fresh()->getAllPermissions()->pluck('name')->all())->toBe([]);
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->assertDatabaseCount('team_join_redemptions', 1);
    $this->actingAs($ineligible, 'web')->withSession(joinSession($ineligible));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->actingAs($second, 'web')->withSession(joinSession($second));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk();
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->actingAs($third, 'web')->withSession(joinSession($third));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'used_count' => 2]);
    $this->assertDatabaseCount('team_join_redemptions', 2);
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $this->getJson($base.'?state=exhausted')->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.can_rotate', false);
    expect(json_encode(DB::table('activity_log')->where('log_name', 'team')->get()))->not->toContain($code, 'example.test');
});

it('requires scoped explicit join-code permission and does not offer join-code management capability for redemption', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Scoped team', 'active' => true]);
    $ordinary = joinTeamRole($team);
    $privileged = joinTeamRole($team, 'Join coordinator', ['team.members.view', 'team.join_codes.manage']);
    $admin = joinUser();
    $member = joinUser();
    foreach ([[$admin, true], [$member, false]] as [$user, $isAdmin]) {
        $membership = TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => $isAdmin]);
        DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team->id, 'membership_id' => $membership->id, 'team_role_id' => $privileged->id, 'created_at' => now(), 'updated_at' => now()]);
    }
    $path = '/api/v1/workspace/'.$team->id.'/join-codes';
    $this->actingAs($member, 'web')->withSession(joinSession($member));
    $this->getJson($path)->assertForbidden();
    $this->actingAs($admin, 'web')->withSession(joinSession($admin));
    $this->getJson('/api/v1/workspace/'.$team->id)->assertJsonPath('capabilities.manage_join_codes', true);
    $this->getJson($path.'/roles')->assertOk()->assertJsonCount(1, 'items')->assertJsonPath('items.0.id', (string) $ordinary->id);
    $this->postJson($path, joinInput($privileged))->assertForbidden();
    $this->postJson($path, joinInput($ordinary))->assertCreated();
    $this->getJson('/api/v1/teams/'.$team->id.'/join-codes')->assertForbidden();
});

it('preserves rotation expiry and capacity, denies stale generation, changed email, revoked and disabled invitation epochs', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Join team', 'active' => true]);
    $role = joinTeamRole($team);
    $issuer = joinIssuer();
    $recipient = joinUser([], ['email' => 'one@example.test']);
    $path = '/api/v1/teams/'.$team->id.'/join-codes';
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $receipt = $this->postJson($path, joinInput($role))->assertCreated()->json();
    $id = $receipt['join_code']['id'];
    $code = $receipt['manual_code'];
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk();
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $rotated = $this->postJson($path.'/'.$id.'/rotate', ['version' => 1])->assertOk()->assertJsonPath('join_code.version', 2)->assertJsonPath('join_code.remaining', 2)->assertJsonPath('join_code.expires_at', $receipt['join_code']['expires_at'])->json();
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $rotated['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk();
    $recipient->forceFill(['email' => 'changed@evil.test', 'email_verified_at' => now()])->save();
    $this->actingAs($recipient->fresh(), 'web')->withSession(joinSession($recipient->fresh()));
    $this->postJson('/api/v1/invitations/accept', ['version' => 2])->assertNotFound();
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $this->postJson($path.'/'.$id.'/revoke', ['version' => 2, 'reason' => 'Intake ended'])->assertOk()->assertJsonPath('join_code.state', 'revoked');
    $this->assertDatabaseCount('team_join_redemptions', 0);
    $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'revocation_reason' => 'Intake ended']);
    $this->withSession(joinSession($issuer));
    $this->postJson($path, joinInput($role))->assertCreated();
    setRuntimeAuthFixture(['invitation_enabled' => false, 'invitation_epoch' => 2]);
    $this->getJson($path.'?state=invalidated')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('can_create', false);
    $this->withSession(joinSession($issuer));
    $this->postJson($path, joinInput($role))->assertForbidden();
});

it('does not install join-code storage or permission in Teams OFF and keeps its routes unavailable', function (): void {
    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        test()->markTestSkipped('Teams OFF scenario.');
    }
    expect(Schema::hasTable('team_join_codes'))->toBeFalse();
    $this->assertDatabaseMissing('permissions', ['name' => 'teams.join_codes.manage']);
    $user = joinUser([PortalSession::ENTRY_PERMISSION]);
    $this->actingAs($user, 'web')->withSession(joinSession($user));
    $this->getJson('/api/v1/teams/'.Str::uuid7().'/join-codes')->assertNotFound();
    $this->postJson('/api/v1/invitations/prepare', ['code' => str_repeat('A', 43)])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
});

it('enforces normal guest registration verification and does not allow reusable code as a private registration bypass', function (): void {
    joinMode();
    Notification::fake();
    $team = Team::create(['name' => 'Guest team', 'active' => true]);
    $role = joinTeamRole($team);
    $issuer = joinIssuer();
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $code = $this->postJson('/api/v1/teams/'.$team->id.'/join-codes', joinInput($role))->assertCreated()->json('manual_code');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('/api/v1/invitations/prepare', ['code' => $code])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertUnauthorized();
    $signup = ['name' => 'Joined account', 'email' => 'new@example.test', 'password' => 'synthetic-join-signup-password', 'password_confirmation' => 'synthetic-join-signup-password'];
    setRuntimeAuthFixture(['registration_enabled' => false]);
    $this->postJson('/api/v1/invitations/register', $signup)->assertNotFound();
    $this->postJson('/api/v1/auth/register', $signup)->assertForbidden();
    $this->assertDatabaseMissing('users', ['email' => $signup['email']]);
    setRuntimeAuthFixture(['registration_enabled' => true]);
    $this->postJson('/api/v1/auth/register', $signup)->assertCreated();
    $target = User::query()->where('email', $signup['email'])->firstOrFail();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'verification_required');
    $this->getJson('/api/v1/invitations/review')->assertForbidden();
    $this->assertDatabaseCount('team_memberships', 0);
    $signed = URL::temporarySignedRoute('verification.verify', now()->addMinutes(5), ['id' => $target->id, 'hash' => sha1($target->email)], absolute: false);
    $this->get($signed)->assertRedirect('/verify-email?verified=1&invitation=continue');
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'access_required');
    $this->getJson('/api/v1/invitations/review')->assertOk()->assertJsonPath('invitation.kind', 'join_code');
    $this->assertDatabaseCount('team_memberships', 0);
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNoContent();
    $this->getJson('/api/v1/auth/session')->assertJsonPath('state', 'team_workspace');
    $this->assertDatabaseHas('team_memberships', ['user_id' => $target->id, 'team_id' => $team->id, 'team_admin' => false]);
});

it('rechecks exact expiry, current issuer authority, role definition and team archive before explicit redemption', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Expiry team', 'active' => true]);
    $role = joinTeamRole($team);
    $issuer = joinIssuer();
    $recipient = joinUser([], ['email' => 'member@example.test']);
    $path = '/api/v1/teams/'.$team->id.'/join-codes';
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $this->postJson($path, joinInput($role, extra: ['expires_at' => now()->subSecond()->utc()->format('Y-m-d\TH:i:s\Z')]))->assertUnprocessable()->assertJsonValidationErrors('expires_at');
    $this->postJson($path, joinInput($role, extra: ['expires_at' => now()->addDays(8)->utc()->format('Y-m-d\TH:i:s\Z')]))->assertUnprocessable();
    $expiry = now()->addMinutes(2)->utc();
    $receipt = $this->postJson($path, joinInput($role, extra: ['expires_at' => $expiry->format('Y-m-d\TH:i:s\Z')]))->assertCreated()->json();
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk();
    $this->travelTo($expiry);
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $this->getJson($path.'?state=expired')->assertOk()->assertJsonPath('data.0.id', $receipt['join_code']['id']);
    $receipt = $this->postJson($path, joinInput($role))->assertCreated()->json();
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $role->increment('definition_version');
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $receipt = $this->postJson($path, joinInput($role, extra: ['role_definition_version' => 2]))->assertCreated()->json();
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $issuer->revokePermissionTo('teams.join_codes.manage');
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $issuer->givePermissionTo('teams.join_codes.manage');
    $issuer->increment('access_revision');
    $this->actingAs($issuer->fresh(), 'web')->withSession(joinSession($issuer->fresh()));
    $this->getJson($path.'?state=invalidated')->assertOk()->assertJsonCount(2, 'data');
    $receipt = $this->postJson($path, joinInput($role, extra: ['role_definition_version' => 2]))->assertCreated()->json();
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    DB::transaction(function () use ($team): void {
        AccessMutationLock::acquire();
        app(JoinCodeService::class)->invalidateTeamLocked($team);
        $team->update(['active' => false]);
    });
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $team->update(['active' => true]);
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->assertDatabaseCount('team_memberships', 0);
    $this->assertDatabaseCount('team_join_redemptions', 0);
});

it('rolls back membership, usage, redemption and request resolution together if audit recording cannot commit', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Atomic team', 'active' => true, 'access_requests_open' => true]);
    $role = joinTeamRole($team);
    $issuer = joinIssuer();
    $recipient = joinUser([], ['email' => 'atomic@example.test']);
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $pending = $this->postJson('/api/v1/access/request', ['team_id' => $team->id])->assertCreated()->json('request.id');
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $receipt = $this->postJson('/api/v1/teams/'.$team->id.'/join-codes', joinInput($role, 1))->assertCreated()->json();
    $id = $receipt['join_code']['id'];
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertOk();
    // The audit version limit makes the final event fail after the attempted writes.
    DB::table('teams')->where('id', $team->id)->update(['version' => 9007199254740990]);
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertStatus(503);
    $this->assertDatabaseMissing('team_memberships', ['user_id' => $recipient->id]);
    $this->assertDatabaseCount('team_join_redemptions', 0);
    $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'used_count' => 0]);
    $this->assertDatabaseHas('access_requests', ['id' => $pending, 'state' => 'pending']);
    $this->assertDatabaseMissing('activity_log', ['log_name' => 'team', 'event' => 'join_code.redeemed']);
});

it('keeps filtered status aligned with current credential and permission eligibility without relying only on issuer revision', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Eligibility status team', 'active' => true]);
    $role = joinTeamRole($team, 'Activity reader', ['team.members.view', 'team.activity.view']);
    $issuer = joinIssuer();
    $issuer->givePermissionTo('teams.activity.view');
    $manager = joinIssuer();
    $recipient = joinUser([], ['email' => 'status@example.test']);
    $path = '/api/v1/teams/'.$team->id.'/join-codes';
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $receipt = $this->postJson($path, joinInput($role))->assertCreated()->json();
    $issuer->revokePermissionTo('teams.activity.view');
    $this->actingAs($manager, 'web')->withSession(joinSession($manager));
    $this->getJson($path.'?state=invalidated')->assertOk()->assertJsonPath('data.0.id', $receipt['join_code']['id'])->assertJsonPath('data.0.state', 'invalidated');
    $this->getJson($path.'?state=active')->assertOk()->assertJsonCount(0, 'data');
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/prepare', ['code' => $receipt['manual_code']])->assertNoContent();
    $this->getJson('/api/v1/invitations/review')->assertNotFound();
    $issuer->givePermissionTo('teams.activity.view');
    // The stored issuer no longer has any viable credential, even though its access revision was not changed.
    DB::table('users')->where('id', $issuer->id)->update(['password' => '']);
    $this->actingAs($manager, 'web')->withSession(joinSession($manager));
    $this->getJson($path.'?state=invalidated')->assertOk()->assertJsonPath('data.0.id', $receipt['join_code']['id']);
    $this->actingAs($recipient, 'web')->withSession(joinSession($recipient));
    $this->postJson('/api/v1/invitations/accept', ['version' => 1])->assertNotFound();
    $this->assertDatabaseCount('team_join_redemptions', 0);
});

it('preserves join-code registry state precedence, literal filters and exact team scope without mutation', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Registry team', 'active' => true]);
    $other = Team::create(['name' => 'Other registry team', 'active' => true]);
    $role = joinTeamRole($team);
    $otherRole = joinTeamRole($other);
    $issuer = joinIssuer();
    $path = '/api/v1/teams/'.$team->id.'/join-codes';
    $this->actingAs($issuer, 'web');
    $names = ['Registry 100% Expired', 'Registry 100% Invalidated', 'Registry 100X Active'];
    $receipts = [];
    foreach ($names as $name) {
        $receipts[] = $this->withSession(joinSession($issuer))->postJson($path, joinInput($role, extra: ['name' => $name]))->assertCreated()->json();
    }
    $otherReceipt = $this->withSession(joinSession($issuer))->postJson('/api/v1/teams/'.$other->id.'/join-codes',
        joinInput($otherRole, extra: ['name' => 'Registry 100% Other']))->assertCreated()->json();
    $expired = $receipts[0]['join_code']['id'];
    $invalidated = $receipts[1]['join_code']['id'];
    $active = $receipts[2]['join_code']['id'];
    DB::table('team_join_codes')->whereIn('id', [$expired, $invalidated])->increment('invitation_epoch');
    DB::table('team_join_codes')->where('id', $expired)->update(['expires_at' => now()->subMinute()]);
    $events = DB::table('activity_log')->where('log_name', 'team')->count();

    $literal = ['search' => '100%', 'sort' => 'name', 'direction' => 'asc'];
    $list = $this->getJson($path.'?'.http_build_query([...$literal, 'page' => 999]))->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('current_page', 1)->assertJsonPath('total', 2)
        ->assertJsonPath('data.0.id', $expired)->assertJsonPath('data.0.state', 'expired')
        ->assertJsonPath('data.1.id', $invalidated)->assertJsonPath('data.1.state', 'invalidated')->json('data');
    expect(json_encode($list))->not->toContain($otherReceipt['join_code']['id'], $receipts[0]['manual_code'], 'token_digest', 'issuer_user_id');
    foreach (['expired' => $expired, 'invalidated' => $invalidated] as $state => $id) {
        $this->getJson($path.'?'.http_build_query([...$literal, 'state' => $state]))->assertOk()
            ->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.state', $state);
    }
    $this->getJson($path.'?'.http_build_query([...$literal, 'state' => 'active']))->assertOk()->assertJsonPath('total', 0);
    $this->getJson($path.'?state=active')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $active);
    expect(DB::table('activity_log')->where('log_name', 'team')->count())->toBe($events);
    $this->assertDatabaseCount('team_join_redemptions', 0);
    foreach ([$expired, $invalidated, $active] as $id) {
        $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'used_count' => 0, 'version' => 1]);
    }
    $reader = joinUser([PortalSession::ENTRY_PERMISSION, 'teams.view', 'teams.invitations.manage']);
    $this->actingAs($reader, 'web')->withSession(joinSession($reader));
    $this->getJson($path.'?state=unknown')->assertUnprocessable()->assertJsonValidationErrors('state');
    $this->getJson($path)->assertForbidden();
});

it('retains fresh proof after a denied or stale join-code operation and consumes it only after a committed exact-team change', function (): void {
    joinMode();
    $team = Team::create(['name' => 'Synthetic issuer proof team', 'active' => true]);
    $other = Team::create(['name' => 'Synthetic other issuer team', 'active' => true]);
    $role = joinTeamRole($team);
    $otherRole = joinTeamRole($other);
    $issuer = joinIssuer();
    $base = '/api/v1/teams/'.$team->id.'/join-codes';
    $otherBase = '/api/v1/teams/'.$other->id.'/join-codes';
    $this->actingAs($issuer, 'web')->withSession(joinSession($issuer));
    $this->postJson($base, joinInput($otherRole))->assertNotFound();
    $this->postJson($base, joinInput($role, extra: ['role_definition_version' => 2]))->assertConflict();
    $this->assertDatabaseCount('team_join_codes', 0);
    $issued = $this->postJson($base, joinInput($role))->assertCreated()->json();
    $id = $issued['join_code']['id'];
    $this->postJson($base, joinInput($role))->assertStatus(423);
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 1])->assertStatus(423);
    $this->withSession(joinSession($issuer));
    $this->postJson($otherBase.'/'.$id.'/rotate', ['version' => 1])->assertNotFound();
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 2])->assertConflict();
    $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'team_id' => $team->id, 'version' => 1, 'generation' => 1]);
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 1])->assertOk()->assertJsonPath('join_code.version', 2);
    $this->postJson($base.'/'.$id.'/rotate', ['version' => 2])->assertStatus(423);
    $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'team_id' => $team->id, 'version' => 2, 'generation' => 2, 'used_count' => 0]);
    $this->postJson($base.'/'.$id.'/revoke', ['version' => 2, 'reason' => 'Synthetic closure'])->assertStatus(423);
    $this->withSession(joinSession($issuer));
    $this->postJson($otherBase.'/'.$id.'/revoke', ['version' => 2, 'reason' => 'Synthetic closure'])->assertNotFound();
    $this->postJson($base.'/'.$id.'/revoke', ['version' => 1, 'reason' => 'Synthetic closure'])->assertConflict();
    $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'team_id' => $team->id, 'version' => 2, 'generation' => 2, 'revoked_at' => null]);
    $revoked = $this->postJson($base.'/'.$id.'/revoke', ['version' => 2, 'reason' => 'Synthetic closure'])->assertOk()->assertJsonPath('join_code.state', 'revoked')->assertJsonPath('join_code.version', 3)->json();
    expect($revoked)->not->toHaveKey('manual_code');
    $this->postJson($base.'/'.$id.'/revoke', ['version' => 3, 'reason' => 'Synthetic repeat'])->assertStatus(423);
    $this->assertDatabaseHas('team_join_codes', ['id' => $id, 'team_id' => $team->id, 'version' => 3, 'generation' => 2, 'used_count' => 0, 'revocation_reason' => 'Synthetic closure']);
});
