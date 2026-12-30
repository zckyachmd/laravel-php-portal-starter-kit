<?php

use App\Access\AdmissionAccess;
use App\Access\PermissionCatalog;
use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\ProductProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\Modules\Addons\AddonPolicy;
use App\Modules\Addons\AddonRuntimeRegistry;
use App\News\NewsAddonAdapter;
use App\News\NewsCurrentEligibility;
use App\News\NewsDeploymentReadiness;
use App\News\NewsDraft;
use App\News\NewsReader;
use App\News\NewsRuntimeWriteGate;
use App\News\NewsScope;
use App\News\NewsWriter;
use App\Services\Settings\RuntimeSettings;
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
final class SyntheticNewsReadiness implements NewsDeploymentReadiness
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

/** @return array{AddonPolicy,AddonPermissions,NewsWriter,NewsReader,SyntheticNewsReadiness} */
function syntheticNewsRuntime(): array
{
    $readiness = new SyntheticNewsReadiness;
    $registry = new AddonRuntimeRegistry([new NewsAddonAdapter($readiness)]);
    $permissions = new AddonPermissions($registry);
    DB::transaction(fn () => $permissions->register(AddonKey::News));
    $settings = app(RuntimeSettings::class);
    $admission = app(AdmissionAccess::class);
    $portal = app(PortalSession::class);
    $installation = app(InstallationProfile::class);
    $policy = new AddonPolicy($registry, $permissions, $settings, $admission, $portal);
    $eligibility = new NewsCurrentEligibility($policy, $permissions, $installation);
    $writer = new NewsWriter(new NewsRuntimeWriteGate($settings, $installation, $admission, $portal, $policy, $eligibility));
    $reader = new NewsReader($policy, $admission, $portal, $installation, $eligibility);

    return [$policy, $permissions, $writer, $reader, $readiness];
}

function syntheticNewsRuntimeActor(array $grants = [], bool $console = true): User
{
    $actor = User::factory()->create();
    $actor->givePermissionTo([...($console ? [PortalSession::ENTRY_PERMISSION] : []), ...$grants]);

    return $actor->refresh();
}

function syntheticNewsRuntimeRequest(User $actor, ?string $team = null): Request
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

function syntheticNewsActivate(AddonPolicy $policy, Request $request, int $version, bool $enabled = true): array
{
    $review = $policy->review($request, AddonKey::News, $enabled, $version);
    $request->session()->put('auth.password_confirmed_at', now()->timestamp);

    return $policy->commit($request, AddonKey::News, $enabled, $version, $review['token']);
}

function syntheticNewsRuntimeTeam(User $actor, array $keys, bool $admin = false): string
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
    [$policy, $permissions, , , $readiness] = syntheticNewsRuntime();
    expect(array_intersect($permissions->application(AddonKey::News), array_keys(PermissionCatalog::availableGlobal())))->toBe([])
        ->and(DB::table('role_has_permissions')->whereIn('permission_id', DB::table('permissions')->whereIn('name', $permissions->application(AddonKey::News))->select('id'))->count())->toBe(0)
        ->and($policy->current(AddonKey::News)['enabled'])->toBeFalse();

    $broad = syntheticNewsRuntimeActor(['modules.view', 'modules.manage']);
    $request = syntheticNewsRuntimeRequest($broad);
    expect(fn () => $policy->review($request, AddonKey::News, true, 1))->toThrow(HttpException::class);
    expect($policy->descriptor($broad, AddonKey::News))->toMatchArray(['state' => 'disabled', 'can_activate' => false, 'settings_route_key' => null]);

    $operator = syntheticNewsRuntimeActor(['settings.announcements.view', 'settings.announcements.activate']);
    $request = syntheticNewsRuntimeRequest($operator);
    expect($policy->descriptor($operator, AddonKey::News))->toMatchArray(['state' => 'disabled', 'can_activate' => true, 'can_view_settings' => true, 'settings_route_key' => 'settings-modules-news']);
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
    expect(DB::table('portal_runtime_setting_changes')->where('domain', 'announcements')->count())->toBe(1);
    expect(fn () => $policy->commit($request, AddonKey::News, true, 1, $review['token']))->toThrow(HttpException::class);
    $readiness->ready = false;
    expect($policy->descriptor($operator, AddonKey::News))->toMatchArray(['state' => 'enabled', 'deployment_available' => false, 'can_activate' => true]);
    expect(fn () => $policy->requireEnabled(AddonKey::News))->toThrow(HttpException::class);
    $disabled = syntheticNewsActivate($policy, $request, 2, false);
    expect($disabled['enabled'])->toBeFalse()->and($disabled['policy_version'])->toBe(3);
    expect(fn () => $policy->review($request, AddonKey::News, true, 3))->toThrow(HttpException::class);
});

test('real scoped reader and writer use explicit current grants and enabled policy without provider work', function () {
    [$policy, , $writer, $reader] = syntheticNewsRuntime();
    $manager = syntheticNewsRuntimeActor(['settings.announcements.view', 'settings.announcements.activate', 'announcements.view', 'announcements.manage', 'announcements.publish', 'announcements.archive']);
    $readerActor = syntheticNewsRuntimeActor(['announcements.view']);
    $denied = syntheticNewsRuntimeActor();
    $request = syntheticNewsRuntimeRequest($manager);
    expect(fn () => $writer->create($request, new NewsDraft('Global', 'Body', NewsScope::Global, [], 30, true), 1))->toThrow(HttpException::class);
    syntheticNewsActivate($policy, $request, 1);
    $draft = $writer->create($request, new NewsDraft('Global', 'Body', NewsScope::Global, [], 30, true), 2);
    expect(fn () => $reader->detail($request, $draft['id']))->toThrow(HttpException::class);
    $request->session()->put('auth.password_confirmed_at', now()->timestamp);
    $writer->publish($request, $draft['id'], 1, 2);
    $readRequest = syntheticNewsRuntimeRequest($readerActor);
    expect($reader->dashboard($readRequest)[0]['title'])->toBe('Global')
        ->and($reader->detail($readRequest, $draft['id'])['body_markdown'])->toBe('Body')
        ->and($reader->listing($readRequest)[0])->not->toHaveKey('body_markdown')
        ->and($reader->listing($readRequest)[0]['unread'])->toBeFalse();
    expect(DB::table('portal_announcement_recipients')->where('user_id', $readerActor->id)->count())->toBe(1)
        ->and(DB::table('portal_announcement_recipients')->where('user_id', $denied->id)->count())->toBe(0);
    expect(fn () => $reader->detail(syntheticNewsRuntimeRequest($denied), $draft['id']))->toThrow(HttpException::class);

    if (ProductProfile::TEAMS_MODE === TeamsMode::TeamWorkspace) {
        $member = syntheticNewsRuntimeActor([], false);
        $foreign = syntheticNewsRuntimeActor([], false);
        $own = syntheticNewsRuntimeTeam($member, ['team.announcements.view', 'team.announcements.manage', 'team.announcements.publish'], true);
        $other = syntheticNewsRuntimeTeam($foreign, ['team.announcements.view']);
        $teamRequest = syntheticNewsRuntimeRequest($member, $own);
        $teamDraft = $writer->create($teamRequest, new NewsDraft('Own team', 'Team content', NewsScope::Teams, [$own], 30, false), 2);
        $teamRequest->session()->put('auth.password_confirmed_at', now()->timestamp);
        $writer->publish($teamRequest, $teamDraft['id'], 1, 2);
        expect(array_column($reader->listing($teamRequest), 'title'))->toBe(['Own team']);
        expect(fn () => $reader->detail(syntheticNewsRuntimeRequest($foreign, $other), $teamDraft['id']))->toThrow(HttpException::class);
        expect(fn () => $reader->detail(syntheticNewsRuntimeRequest($manager), $teamDraft['id']))->toThrow(HttpException::class);
        DB::table('team_memberships')->where('team_id', $own)->where('user_id', $member->id)->update(['active' => false]);
        expect(fn () => $reader->detail(syntheticNewsRuntimeRequest($member, $own), $teamDraft['id']))->toThrow(HttpException::class);
    }
    $request = syntheticNewsRuntimeRequest($manager);
    syntheticNewsActivate($policy, $request, 2, false);
    expect(fn () => $reader->detail(syntheticNewsRuntimeRequest($readerActor), $draft['id']))->toThrow(HttpException::class);
    expect(DB::table('portal_announcements')->where('id', $draft['id'])->value('status'))->toBe('published');
});
