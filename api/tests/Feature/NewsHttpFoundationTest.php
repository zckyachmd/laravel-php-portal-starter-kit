<?php

use App\Auth\PortalSession;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\News\NewsDeploymentReadiness;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

final class HttpSyntheticNewsReadiness implements NewsDeploymentReadiness
{
    public function available(): bool
    {
        return true;
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void {}
}

function httpNewsLogin(object $test, User $actor): void
{
    $test->actingAs($actor, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($actor)]);
}

test('default News HTTP endpoints stay unavailable and explicit registration does not grant roles or enable add-on', function () {
    setForceMfaFixture(false);
    $actor = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);
    httpNewsLogin($this, $actor);
    $this->getJson('/api/v1/news')->assertNotFound();
    $this->getJson('/api/v1/settings/modules/news')->assertNotFound();
    $this->artisan('app:news:register-permissions')->assertExitCode(1);
    $this->artisan('app:news:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $keys = app(AddonPermissions::class)->application(AddonKey::News);
    expect(DB::table('role_has_permissions')->whereIn('permission_id', DB::table('permissions')->whereIn('name', $keys)->select('id'))->count())->toBe(0);
    expect(array_intersect($keys, $actor->fresh()->getAllPermissions()->pluck('name')->all()))->toBe([]);
    $this->getJson('/api/v1/news')->assertNotFound();
    $this->getJson('/api/v1/settings/modules/news')->assertForbidden();
});

test('synthetic ready News HTTP vertical slice reviews activation and publish before exact scoped reading', function () {
    setForceMfaFixture(false);
    app()->instance(NewsDeploymentReadiness::class, new HttpSyntheticNewsReadiness);
    $this->artisan('app:news:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $actor = User::factory()->create();
    $actor->givePermissionTo([
        PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.manage', 'settings.announcements.activate',
        'announcements.view', 'announcements.manage', 'announcements.publish', 'announcements.archive', 'modules.view',
    ]);
    httpNewsLogin($this, $actor);
    $this->getJson('/api/v1/settings/modules/news')->assertOk()->assertJsonPath('enabled', false)->assertJsonPath('version', 1);
    $this->getJson('/api/v1/modules/addons')->assertOk()->assertJsonPath('addons.0.state', 'disabled');
    $activation = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $activation])->assertOk()->assertJsonPath('enabled', true)->assertJsonPath('policy_version', 2);
    $settings = ['version' => 2, 'default_expiry_days' => 45, 'archive_retention_days' => 180];
    $token = $this->postJson('/api/v1/settings/modules/news/review', $settings)->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/settings/modules/news/commit', [...$settings, 'review_token' => $token])->assertOk()->assertJsonPath('version', 3)->assertJsonPath('default_expiry_days', 45);
    $draft = ['policy_version' => 3, 'scope_kind' => 'global', 'team_ids' => [], 'title' => 'HTTP synthetic', 'body_markdown' => 'Safe fixture', 'expiry_days' => 45, 'pinned' => false];
    $id = $this->postJson('/api/v1/news/manage', $draft)->assertCreated()->assertJsonPath('status', 'draft')->json('id');
    $this->getJson('/api/v1/news/manage')->assertOk()->assertJsonPath('data.0.id', $id);
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    $review = $this->postJson('/api/v1/news/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 3, 'review_token' => $review])->assertOk()->assertJsonPath('status', 'published');
    $this->getJson('/api/v1/news/'.$id)->assertOk()->assertJsonPath('body_markdown', 'Safe fixture');
    $this->getJson('/api/v1/news/dashboard')->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonMissingPath('data.0.body_markdown');
    $this->getJson('/api/v1/news?search=missing')->assertOk()->assertJsonCount(0, 'data');
    $archive = $this->postJson('/api/v1/news/manage/'.$id.'/archive/review', ['revision' => 2, 'policy_version' => 3])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/news/manage/'.$id.'/archive/commit', ['revision' => 2, 'policy_version' => 3, 'review_token' => $archive])->assertOk()->assertJsonPath('status', 'archived');
    $this->getJson('/api/v1/news/'.$id)->assertNotFound();
    expect(DB::table('portal_announcement_recipients')->where('announcement_id', $id)->count())->toBe(1);
});

function httpSyntheticNewsTeam(User $actor, array $keys, bool $admin = false): string
{
    $team = (string) Str::uuid7();
    $membership = (string) Str::uuid7();
    $role = (string) Str::uuid7();
    DB::table('teams')->insert(['id' => $team, 'name' => 'Synthetic HTTP team', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_memberships')->insert(['id' => $membership, 'team_id' => $team, 'user_id' => $actor->id, 'active' => true, 'team_admin' => $admin, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_roles')->insert(['id' => $role, 'team_id' => $team, 'name' => 'Synthetic HTTP role', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team, 'membership_id' => $membership, 'team_role_id' => $role, 'created_at' => now(), 'updated_at' => now()]);
    foreach ($keys as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team, 'team_role_id' => $role, 'permission_key' => $key]);
    }

    return $team;
}

test('workspace HTTP route uses the announcement id, exact own membership and capability', function () {
    if (ProductProfile::TEAMS_MODE !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Workspace routes are unavailable in SingleWorkspace mode.');
    }
    setForceMfaFixture(false);
    app()->instance(NewsDeploymentReadiness::class, new HttpSyntheticNewsReadiness);
    $this->artisan('app:news:register-permissions', ['--confirm' => true])->assertExitCode(0);
    $admin = User::factory()->create();
    $admin->givePermissionTo([PortalSession::ENTRY_PERMISSION, 'settings.announcements.view', 'settings.announcements.activate']);
    httpNewsLogin($this, $admin);
    $token = $this->postJson('/api/v1/modules/addons/announcements/activation/review', ['enabled' => true, 'policy_version' => 1])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson('/api/v1/modules/addons/announcements/activation/commit', ['enabled' => true, 'policy_version' => 1, 'review_token' => $token])->assertOk();
    $member = User::factory()->create();
    $foreign = User::factory()->create();
    $teamA = httpSyntheticNewsTeam($member, ['team.announcements.view', 'team.announcements.manage', 'team.announcements.publish'], true);
    $teamB = httpSyntheticNewsTeam($foreign, ['team.announcements.view']);
    httpNewsLogin($this, $member);
    $path = '/api/v1/workspace/'.$teamA.'/news';
    $input = ['policy_version' => 2, 'scope_kind' => 'teams', 'team_ids' => [$teamA], 'title' => 'Own team', 'body_markdown' => 'Team HTTP fixture', 'expiry_days' => 30, 'pinned' => false];
    $this->postJson($path.'/manage', [...$input, 'team_ids' => [$teamB]])->assertNotFound();
    $id = $this->postJson($path.'/manage', $input)->assertCreated()->json('id');
    $this->getJson($path.'/manage/'.$id)->assertOk()->assertJsonPath('id', $id);
    $token = $this->postJson($path.'/manage/'.$id.'/publish/review', ['revision' => 1, 'policy_version' => 2])->assertOk()->json('token');
    $this->withSession(['auth.password_confirmed_at' => now()->timestamp])->postJson($path.'/manage/'.$id.'/publish/commit', ['revision' => 1, 'policy_version' => 2, 'review_token' => $token])->assertOk();
    $this->getJson($path.'/'.$id)->assertOk()->assertJsonPath('scope.teamId', $teamA);
    httpNewsLogin($this, $foreign);
    $this->getJson('/api/v1/workspace/'.$teamB.'/news/'.$id)->assertNotFound();
    $this->getJson($path.'/'.$id)->assertNotFound();
});
