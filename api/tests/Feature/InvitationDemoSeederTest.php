<?php

use App\Access\PermissionCatalog;
use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use Database\Seeders\InvitationDemoSeeder;
use Database\Seeders\ManagementDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    putenv('PORTAL_MANAGEMENT_DEMO_DATABASE='.DB::connection()->getDatabaseName());
    putenv('PORTAL_INVITATION_DEMO_DATABASE='.DB::connection()->getDatabaseName());
});
afterEach(function (): void {
    putenv('PORTAL_MANAGEMENT_DEMO_DATABASE');
    putenv('PORTAL_INVITATION_DEMO_DATABASE');
});

function invitationDemoAdmin(): User
{
    $actor = User::factory()->create();
    $role = Role::query()->create(['name' => 'Fixture Protected', 'guard_name' => 'web']);
    DB::table('app_role_definitions')->insert(['role_id' => $role->getKey(), 'name_key' => 'fixture protected', 'version' => 1, 'system_kind' => 'super_admin']);
    $role->syncPermissions(array_keys(PermissionCatalog::availableGlobal()));
    $actor->assignRole($role);

    return $actor;
}

it('seeds independent synthetic invitation samples without modifying existing accounts or sending mail, and reruns without mutation', function (): void {
    Notification::fake();
    Mail::fake();
    invitationDemoAdmin();
    User::factory()->create();
    $this->seed(ManagementDemoSeeder::class);
    $teams = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace;
    // Model the real UAT change: existing Management fixture role archived and grants removed.
    $oldRole = Role::query()->where('name', 'Demo Directory Viewer')->sole();
    DB::table('model_has_roles')->where('role_id', $oldRole->getKey())->delete();
    DB::table('app_role_definitions')->where('role_id', $oldRole->getKey())->update(['archived_at' => now()]);
    $oldIds = DB::table('users')->pluck('id')->all();
    $oldRoles = DB::table('roles')->pluck('id')->all();
    $snapshot = fn () => [DB::table('users')->whereIn('id', $oldIds)->get()->toJson(), DB::table('model_has_roles')->whereIn('model_id', $oldIds)->get()->toJson(), DB::table('app_role_definitions')->whereIn('role_id', $oldRoles)->get()->toJson(), ...($teams ? [DB::table('team_memberships')->whereIn('user_id', $oldIds)->get()->toJson()] : [])];
    $beforeExisting = $snapshot();
    $this->seed(InvitationDemoSeeder::class);
    $this->assertDatabaseCount('portal_invitations', $teams ? 9 : 5);
    expect(DB::table('portal_invitations')->where('state', 'accepted')->count())->toBe($teams ? 2 : 1);
    expect(DB::table('portal_invitations')->where('state', 'revoked')->count())->toBe($teams ? 2 : 1);
    expect(DB::table('portal_invitations')->where('state', 'pending')->where('expires_at', '<', now())->count())->toBe($teams ? 2 : 1);
    expect(DB::table('portal_invitations')->where('state', 'pending')->where('expires_at', '>', now())->count())->toBe($teams ? 3 : 2);
    $this->assertDatabaseHas('portal_invitations', ['recipient_kind' => 'new_account', 'recipient_email' => 'invitation-demo-new@example.test', 'recipient_user_id' => null, 'state' => 'pending']);
    expect(User::query()->where('email', 'invitation-demo-new@example.test')->exists())->toBeFalse();
    foreach (DB::table('portal_invitations')->get() as $row) {
        expect($row->token_digest)->toMatch('/^[a-f0-9]{64}$/D');
        expect($row->delivery_method)->toBe('manual_code');
    }
    if ($teams) {
        $this->assertDatabaseCount('portal_team_join_codes', 4);
        $this->assertDatabaseCount('portal_team_join_redemptions', 2);
        $this->assertDatabaseHas('portal_team_join_codes', ['name' => 'Demo Join Code • Exhausted', 'join_limit' => 2, 'used_count' => 2]);
        $this->assertDatabaseHas('portal_team_join_codes', ['name' => 'Demo Join Code • Active', 'join_limit' => 2, 'used_count' => 0]);
        expect(DB::table('portal_team_join_codes')->whereNotNull('revoked_at')->count())->toBe(1);
        expect(DB::table('portal_team_join_codes')->where('expires_at', '<', now())->count())->toBe(1);
    } else {
        expect(DB::connection()->getSchemaBuilder()->hasTable('portal_team_join_codes'))->toBeFalse();
    }
    expect($snapshot())->toBe($beforeExisting);
    $newUsers = User::query()->where('username', 'like', 'invitation-demo-%')->get();
    expect($newUsers->count())->toBe(4);
    expect(DB::table('model_has_roles')->whereIn('model_id', $newUsers->pluck('id'))->count())->toBe(1);
    expect(DB::table('model_has_permissions')->whereIn('model_id', $newUsers->pluck('id'))->count())->toBe(0);
    if ($teams) {
        $newTeam = DB::table('teams')->where('name', 'Invitation Demo Operations')->sole();
        expect(DB::table('team_memberships')->where('team_id', $newTeam->id)->count())->toBe(3);
        expect(DB::table('team_memberships')->where('team_id', $newTeam->id)->where('team_admin', true)->count())->toBe(1);
        expect(DB::table('team_role_assignments')->where('team_id', $newTeam->id)->count())->toBe(2);
    }
    $fixtureTables = ['portal_invitations', 'portal_admission_events', 'portal_access_mutation_lock', ...($teams ? ['portal_team_join_codes', 'portal_team_join_redemptions', 'team_events', 'teams'] : [])];
    $before = array_map(fn ($table) => DB::table($table)->get()->toJson(), $fixtureTables);
    $this->seed(InvitationDemoSeeder::class);
    expect(array_map(fn ($table) => DB::table($table)->get()->toJson(), $fixtureTables))->toBe($before);
    Notification::assertNothingSent();
    Mail::assertNothingSent();
});

it('refuses production, wrong database, and missing protected administrator', function (): void {
    expect(fn () => $this->seed(InvitationDemoSeeder::class))->toThrow(RuntimeException::class);
    invitationDemoAdmin();
    putenv('PORTAL_INVITATION_DEMO_DATABASE=wrong-target');
    expect(fn () => $this->seed(InvitationDemoSeeder::class))->toThrow(RuntimeException::class, 'Confirm the exact');
    putenv('PORTAL_INVITATION_DEMO_DATABASE='.DB::connection()->getDatabaseName());
    $this->app->detectEnvironment(fn () => 'production');
    expect(fn () => app(InvitationDemoSeeder::class)->run())->toThrow(RuntimeException::class, 'local/testing only');
    $this->assertDatabaseCount('portal_invitations', 0);
});

it('refuses collision of the reserved new recipient and leaves existing data untouched', function (): void {
    invitationDemoAdmin();
    $this->seed(ManagementDemoSeeder::class);
    $existing = User::factory()->create(['email' => 'invitation-demo-new@example.test']);
    expect(fn () => $this->seed(InvitationDemoSeeder::class))->toThrow(RuntimeException::class, 'collision');
    $this->assertDatabaseCount('portal_invitations', 0);
    expect($existing->fresh()->email)->toBe('invitation-demo-new@example.test');
});

it('refuses partial or tampered fixture without overwriting it', function (): void {
    invitationDemoAdmin();
    $this->seed(ManagementDemoSeeder::class);
    $this->seed(InvitationDemoSeeder::class);
    $row = DB::table('portal_invitations')->where('recipient_kind', 'new_account')->sole();
    DB::table('portal_invitations')->where('id', $row->id)->update(['recipient_email' => 'collision@example.test']);
    $before = DB::table('portal_invitations')->get()->toJson();
    expect(fn () => $this->seed(InvitationDemoSeeder::class))->toThrow(RuntimeException::class, 'collision');
    expect(DB::table('portal_invitations')->get()->toJson())->toBe($before);
});

it('presents all intended states through the real manager APIs and rotates only through the ordinary fresh-proof receipt', function (): void {
    setForceMfaFixture(false);
    $actor = invitationDemoAdmin();
    $this->seed(InvitationDemoSeeder::class);
    $session = ['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor), 'auth.password_confirmed_at' => now()->timestamp];
    $this->actingAs($actor, 'web')->withSession($session);
    $base = '/api/v1/users/invitations';
    $this->getJson($base.'?state=pending')->assertOk()->assertJsonCount(2, 'data');
    foreach (['accepted', 'revoked', 'expired'] as $state) {
        $this->getJson($base.'?state='.$state)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.state', $state);
    }
    $row = DB::table('portal_invitations')->where('recipient_kind', 'new_account')->sole();
    $this->withSession(['auth.password_confirmed_at' => null])->postJson($base.'/'.$row->id.'/rotate', ['version' => 1, 'expires_in_hours' => 24])->assertStatus(423);
    $receipt = $this->withSession($session)->postJson($base.'/'.$row->id.'/rotate', ['version' => 1, 'expires_in_hours' => 24])->assertOk()->assertJsonPath('invitation.version', 2)->json();
    expect(DB::table('portal_invitations')->where('id', $row->id)->value('token_digest'))->toBe(hash('sha256', $receipt['manual_code']));
    expect(json_encode($this->getJson($base)->assertOk()->json()))->not->toContain($receipt['manual_code'], 'token_digest');
    if (app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace) {
        $team = DB::table('teams')->where('name', 'Invitation Demo Operations')->sole();
        $join = '/api/v1/teams/'.$team->id.'/join-codes';
        foreach (['active', 'exhausted', 'revoked', 'expired'] as $state) {
            $this->getJson($join.'?state='.$state)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.state', $state);
        }
        $active = DB::table('portal_team_join_codes')->where('name', 'Demo Join Code • Active')->sole();
        $rotated = $this->withSession($session)->postJson($join.'/'.$active->id.'/rotate', ['version' => 1])->assertOk()->assertJsonPath('join_code.version', 2)->assertJsonPath('join_code.remaining', 2)->json();
        expect(DB::table('portal_team_join_codes')->where('id', $active->id)->value('token_digest'))->toBe(hash('sha256', 'team-join-code:'.$rotated['manual_code']));
        expect(json_encode($this->getJson($join)->assertOk()->json()))->not->toContain($rotated['manual_code'], 'token_digest');
    }
});
