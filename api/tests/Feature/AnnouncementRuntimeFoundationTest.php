<?php

use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Queries\Announcements\AnnouncementReaderQuery;
use App\Services\Access\AdmissionAccess;
use App\Services\Access\PermissionCatalog;
use App\Services\Announcements\AnnouncementAddonAdapter;
use App\Services\Announcements\AnnouncementCurrentEligibility;
use App\Services\Announcements\AnnouncementDeploymentReadiness;
use App\Services\Announcements\AnnouncementRuntimeWriteGate;
use App\Services\Announcements\AnnouncementWriter;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Modules\Addons\AddonRuntimeRegistry;
use App\Services\Settings\RuntimeSettings;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Installation\ProductProfile;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

/** Explicit isolated adapter readiness; production container has no such binding. */
final class SyntheticAnnouncementReadiness implements AnnouncementDeploymentReadiness
{
    public bool $ready = true;

    public function available(): bool
    {
        return $this->ready;
    }

    public function activationChanged(User $actor, bool $enabled, int $version): void
    {
        expect(DB::transactionLevel())->toBeGreaterThan(0);
    }
}

/** @return array{AddonPolicy,AddonPermissions,AnnouncementWriter,AnnouncementReaderQuery,SyntheticAnnouncementReadiness} */
function syntheticAnnouncementRuntime(): array
{
    $readiness = new SyntheticAnnouncementReadiness;
    $registry = new AddonRuntimeRegistry([new AnnouncementAddonAdapter($readiness)]);
    $permissions = new AddonPermissions($registry);
    DB::transaction(fn () => $permissions->register(AddonKey::News));
    $settings = app(RuntimeSettings::class);
    $admission = app(AdmissionAccess::class);
    $portal = app(PortalSession::class);
    $installation = app(InstallationProfile::class);
    $policy = new AddonPolicy($registry, $permissions, $settings, $admission, $portal);
    $eligibility = new AnnouncementCurrentEligibility($policy, $permissions, $installation);
    $writer = new AnnouncementWriter(new AnnouncementRuntimeWriteGate($settings, $installation, $admission, $portal, $policy, $eligibility));
    $reader = new AnnouncementReaderQuery($policy, $admission, $portal, $installation, $eligibility);

    return [$policy, $permissions, $writer, $reader, $readiness];
}

function syntheticAnnouncementRuntimeActor(array $grants = [], bool $console = true): User
{
    $actor = User::factory()->create();
    $actor->givePermissionTo([...($console ? [PortalSession::ENTRY_PERMISSION] : []), ...$grants]);

    return $actor->refresh();
}

function syntheticAnnouncementRuntimeRequest(User $actor, ?string $team = null): Request
{
    Auth::guard('web')->setUser($actor);
    $request = Request::create($team === null ? '/synthetic' : '/synthetic/'.$team);
    $session = new Store('news-test-only', new ArraySessionHandler(120), Str::random(40));
    $session->start();
    $session->put('portal.credential_proof', app(PortalSession::class)->credentialFingerprint($actor));
    $request->setLaravelSession($session);
    if ($team !== null) {
        $route = new Route(['GET'], 'synthetic/{team}', fn () => null);
        $route->name('api.v1.workspace.news.synthetic');
        $route->bind($request);
        $request->setRouteResolver(fn () => $route);
    }

    return $request;
}

function syntheticAnnouncementActivate(AddonPolicy $policy, Request $request, int $version, bool $enabled = true): array
{
    $review = $policy->review($request, AddonKey::News, $enabled, $version);
    $request->session()->put('auth.password_confirmed_at', now()->timestamp);

    return $policy->commit($request, AddonKey::News, $enabled, $version, $review['token']);
}

function syntheticAnnouncementRuntimeTeam(User $actor, array $keys, bool $admin = false): string
{
    $team = (string) Str::uuid7();
    $membership = (string) Str::uuid7();
    $role = (string) Str::uuid7();
    DB::table('teams')->insert(['id' => $team, 'name' => 'Synthetic team', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_memberships')->insert(['id' => $membership, 'team_id' => $team, 'user_id' => $actor->id, 'active' => true, 'team_admin' => $admin, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_roles')->insert(['id' => $role, 'team_id' => $team, 'name' => 'Synthetic role', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
    DB::table('team_role_assignments')->insert(['id' => (string) Str::uuid7(), 'team_id' => $team, 'membership_id' => $membership, 'team_role_id' => $role, 'created_at' => now(), 'updated_at' => now()]);
    foreach ($keys as $key) {
        DB::table('team_role_permissions')->insert(['team_id' => $team, 'team_role_id' => $role, 'permission_key' => $key]);
    }

    return $team;
}

test('shared add-on activation uses exact permission current policy and reviewed fresh proof, never broad module grants', function () {
    [$policy, $permissions, , , $readiness] = syntheticAnnouncementRuntime();
    expect(array_intersect($permissions->application(AddonKey::News), array_keys(PermissionCatalog::availableGlobal())))->toBe([])
        ->and(DB::table('role_has_permissions')->whereIn('permission_id', DB::table('permissions')->whereIn('name', $permissions->application(AddonKey::News))->select('id'))->count())->toBe(0)
        ->and($policy->current(AddonKey::News)['enabled'])->toBeFalse();

    $broad = syntheticAnnouncementRuntimeActor(['modules.view', 'modules.manage']);
    $request = syntheticAnnouncementRuntimeRequest($broad);
    expect(fn () => $policy->review($request, AddonKey::News, true, 1))->toThrow(HttpException::class);
    expect($policy->descriptor($broad, AddonKey::News))->toMatchArray(['state' => 'disabled', 'can_activate' => false, 'settings_route_key' => null]);

    $operator = syntheticAnnouncementRuntimeActor(['settings.announcements.view', 'settings.announcements.activate']);
    $request = syntheticAnnouncementRuntimeRequest($operator);
    expect($policy->descriptor($operator, AddonKey::News))->toMatchArray(['state' => 'disabled', 'can_activate' => true, 'can_view_settings' => true, 'settings_route_key' => 'settings-modules-announcements']);
    $request->session()->put('auth.password_confirmed_at', now()->timestamp);
    $review = $policy->review($request, AddonKey::News, true, 1);
    expect($request->session()->has('auth.password_confirmed_at'))->toBeFalse();
    expect(fn () => $policy->commit($request, AddonKey::News, true, 1, $review['token']))->toThrow(HttpException::class);
    $request->session()->put('auth.password_confirmed_at', now()->timestamp);
    expect(fn () => $policy->commit($request, AddonKey::News, false, 1, $review['token']))->toThrow(HttpException::class);
    $enabled = $policy->commit($request, AddonKey::News, true, 1, $review['token']);
    expect($enabled['enabled'])->toBeTrue()->and($enabled['policy_version'])->toBe(2);
    expect($request->session()->has('portal.addon_activation_review'))->toBeFalse()
        ->and($request->session()->has('auth.password_confirmed_at'))->toBeFalse();
    expect(DB::table('activity_log')->where('log_name', 'settings_runtime')->where('revision_domain', 'announcements')->count())->toBe(1);
    expect(fn () => $policy->commit($request, AddonKey::News, true, 1, $review['token']))->toThrow(HttpException::class);
    $readiness->ready = false;
    expect($policy->descriptor($operator, AddonKey::News))->toMatchArray(['state' => 'enabled', 'deployment_available' => false, 'can_activate' => true]);
    expect(fn () => $policy->requireEnabled(AddonKey::News))->toThrow(HttpException::class);
    $disabled = syntheticAnnouncementActivate($policy, $request, 2, false);
    expect($disabled['enabled'])->toBeFalse()->and($disabled['policy_version'])->toBe(3);
    expect(fn () => $policy->review($request, AddonKey::News, true, 3))->toThrow(HttpException::class);
});

test('real scoped reader and writer use explicit current grants and enabled policy without provider work', function () {
    [$policy, , $writer, $reader] = syntheticAnnouncementRuntime();
    $manager = syntheticAnnouncementRuntimeActor(['settings.announcements.view', 'settings.announcements.activate', 'announcements.view', 'announcements.manage', 'announcements.publish', 'announcements.archive']);
    $readerActor = syntheticAnnouncementRuntimeActor(['announcements.view']);
    $denied = syntheticAnnouncementRuntimeActor();
    $request = syntheticAnnouncementRuntimeRequest($manager);
    expect(fn () => $writer->create($request, new AnnouncementDraft('Global', 'Body', AnnouncementScope::Global, [], 30, true), 1))->toThrow(HttpException::class);
    syntheticAnnouncementActivate($policy, $request, 1);
    $draft = $writer->create($request, new AnnouncementDraft('Global', 'Body', AnnouncementScope::Global, [], 30, true), 2);
    expect(fn () => $reader->detail($request, $draft['id']))->toThrow(HttpException::class);
    $request->session()->put('auth.password_confirmed_at', now()->timestamp);
    $writer->publish($request, $draft['id'], 1, 2);
    $readRequest = syntheticAnnouncementRuntimeRequest($readerActor);
    expect($reader->dashboard($readRequest)[0]['title'])->toBe('Global')
        ->and($reader->detail($readRequest, $draft['id'])['body_markdown'])->toBe('Body')
        ->and($reader->listing($readRequest)[0])->not->toHaveKey('body_markdown')
        ->and($reader->listing($readRequest)[0]['unread'])->toBeFalse();
    expect(DB::table('announcement_recipients')->where('user_id', $readerActor->id)->count())->toBe(1)
        ->and(DB::table('announcement_recipients')->where('user_id', $denied->id)->count())->toBe(0);
    expect(fn () => $reader->detail(syntheticAnnouncementRuntimeRequest($denied), $draft['id']))->toThrow(HttpException::class);

    if (ProductProfile::teamsMode() === TeamsMode::TeamWorkspace) {
        $member = syntheticAnnouncementRuntimeActor([], false);
        $foreign = syntheticAnnouncementRuntimeActor([], false);
        $own = syntheticAnnouncementRuntimeTeam($member, ['team.announcements.view', 'team.announcements.manage', 'team.announcements.publish'], true);
        $other = syntheticAnnouncementRuntimeTeam($foreign, ['team.announcements.view']);
        $teamRequest = syntheticAnnouncementRuntimeRequest($member, $own);
        $teamDraft = $writer->create($teamRequest, new AnnouncementDraft('Own team', 'Team content', AnnouncementScope::Teams, [$own], 30, false), 2);
        $teamRequest->session()->put('auth.password_confirmed_at', now()->timestamp);
        $writer->publish($teamRequest, $teamDraft['id'], 1, 2);
        expect(array_column($reader->listing($teamRequest), 'title'))->toBe(['Own team']);
        expect(fn () => $reader->detail(syntheticAnnouncementRuntimeRequest($foreign, $other), $teamDraft['id']))->toThrow(HttpException::class);
        expect(fn () => $reader->detail(syntheticAnnouncementRuntimeRequest($manager), $teamDraft['id']))->toThrow(HttpException::class);
        DB::table('team_memberships')->where('team_id', $own)->where('user_id', $member->id)->update(['active' => false]);
        expect(fn () => $reader->detail(syntheticAnnouncementRuntimeRequest($member, $own), $teamDraft['id']))->toThrow(HttpException::class);
    }
    $request = syntheticAnnouncementRuntimeRequest($manager);
    syntheticAnnouncementActivate($policy, $request, 2, false);
    expect(fn () => $reader->detail(syntheticAnnouncementRuntimeRequest($readerActor), $draft['id']))->toThrow(HttpException::class);
    expect(DB::table('announcements')->where('id', $draft['id'])->value('status'))->toBe('published');
});

test('global pin ranks before newer team pin and newest ordinary item without crossing scopes', function () {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('Team scopes unavailable.');
    }
    [$policy, , $writer, $reader] = syntheticAnnouncementRuntime();
    $manager = syntheticAnnouncementRuntimeActor(['settings.announcements.view', 'settings.announcements.activate', 'announcements.view', 'announcements.manage', 'announcements.publish']);
    $own = syntheticAnnouncementRuntimeTeam($manager, ['team.announcements.view']);
    $foreign = syntheticAnnouncementRuntimeTeam(syntheticAnnouncementRuntimeActor([], false), ['team.announcements.view']);
    $request = syntheticAnnouncementRuntimeRequest($manager);
    syntheticAnnouncementActivate($policy, $request, 1);
    $this->freezeSecond();
    $end = now()->addMinutes(2)->utc()->toIso8601String();
    foreach ([
        new AnnouncementDraft('Global pin', 'Body', AnnouncementScope::Global, [], 30, true, $end, true),
        new AnnouncementDraft('Team pin', 'Body', AnnouncementScope::Teams, [$own], 30, true),
        new AnnouncementDraft('Foreign pin', 'Body', AnnouncementScope::Teams, [$foreign], 30, true),
        new AnnouncementDraft('Latest', 'Body', AnnouncementScope::Global, [], 30, false),
    ] as $draft) {
        $row = $writer->create($request, $draft, 2);
        $request->session()->put('auth.password_confirmed_at', now()->timestamp);
        $writer->publish($request, $row['id'], 1, 2);
        $this->travel(1)->seconds();
    }
    expect(array_column($reader->dashboard(syntheticAnnouncementRuntimeRequest($manager, $own)), 'title'))->toBe(['Global pin', 'Team pin', 'Latest']);
    expect(array_column($reader->dashboard(syntheticAnnouncementRuntimeRequest($manager)), 'title'))->toBe(['Global pin', 'Latest']);
    $this->travel(2)->minutes();
    $rows = $reader->dashboard(syntheticAnnouncementRuntimeRequest($manager, $own));
    expect(array_column($rows, 'title'))->toBe(['Team pin', 'Latest', 'Global pin'])->and($rows[2]['pinned'])->toBeFalse();
});
