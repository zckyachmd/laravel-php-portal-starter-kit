<?php

use App\Enums\Installation\TeamsMode;
use App\Jobs\SendPresenceInvalidation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\TeamRoleAssignment;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Realtime\Invalidation;
use App\Services\Realtime\Presence;
use App\Services\Teams\TeamAccess;
use App\Support\Installation\ProductProfile;
use App\Support\PortalUrl;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

function presenceConfiguration(): void
{
    setForceMfaFixture(false);
    config([
        'session.driver' => 'database', 'realtime.enabled' => true,
        'realtime.presence_enabled' => true, 'realtime.presence_store' => 'array',
        'app.url' => 'http://localhost:5173', 'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app',
        'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret',
        'broadcasting.connections.reverb.options.host' => '127.0.0.1',
        'broadcasting.connections.reverb.options.port' => 8080,
        'broadcasting.connections.reverb.options.scheme' => 'http',
        'realtime.public_host' => null, 'realtime.public_port' => null,
        'realtime.public_scheme' => null, 'realtime.public_path' => '',
    ]);
    app('session')->forgetDrivers();
}

function presenceAccount(array $permissions = ['admin.console.enter']): User
{
    $user = User::factory()->create(['password' => Hash::make('fixture-password-123')]);
    if ($permissions !== []) {
        $user->givePermissionTo($permissions);
    }

    return $user;
}

function presenceSession(User $user, string $id): void
{
    DB::table('sessions')->insert([
        'id' => $id, 'user_id' => $user->id,
        'payload' => base64_encode(json_encode([
            Auth::guard('web')->getName() => $user->id,
            'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user),
        ], JSON_THROW_ON_ERROR)),
        'last_activity' => now()->timestamp,
    ]);
}

it('requires admitted own-session heartbeat, exact Origin and bounded validated input', function (): void {
    presenceConfiguration();
    Queue::fake();
    $body = ['client_id' => (string) Str::uuid(), 'focused' => true];
    $path = 'http://localhost:5173/api/v1/realtime/presence';
    $headers = ['Origin' => 'http://localhost:5173'];
    $this->postJson($path, $body, $headers)->assertUnauthorized();
    $user = presenceAccount(['admin.console.enter', 'users.view']);
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $this->getJson('/api/v1/realtime/channel')->assertOk()->assertJsonPath('enabled', true);
    $this->postJson($path, $body, ['Origin' => 'http://localhost:9999'])->assertForbidden();
    $this->postJson($path, [...$body, 'user_id' => '123'], $headers)->assertUnprocessable();
    $this->postJson($path, [...$body, 'client_id' => 'bad'], $headers)->assertUnprocessable();
    $this->postJson($path, [...$body, 'focused' => '1'], $headers)->assertUnprocessable();
    $this->postJson($path, $body, $headers)->assertOk()->assertExactJson(['enabled' => true])->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Portal-Url-Prefix', PortalUrl::header());
    $this->getJson('/api/v1/users/'.$user->id)->assertOk()->assertJsonPath('user.presence', 'online');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    expect(app(Presence::class)->states([(string) $user->id])[(string) $user->id])->toBe('offline');
    $this->postJson($path, $body, $headers)->assertUnauthorized();
});

it('does not renew unchanged heartbeat sessions or sliding cookies and normal activity still renews', function (): void {
    presenceConfiguration();
    // The inherited StartSession locking path must still use the configured cache factory.
    config(['session.block' => true, 'session.block_store' => 'array']);
    Queue::fake();
    $user = presenceAccount();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $session = session()->getId();
    $cookie = config('session.cookie');
    $this->withCredentials()->withCookie($cookie, $session);
    $before = DB::table('sessions')->where('id', $session)->first();
    expect($before)->not->toBeNull();
    $body = ['client_id' => (string) Str::uuid(), 'focused' => false];
    $path = 'http://localhost:5173/api/v1/realtime/presence';
    $headers = ['Origin' => 'http://localhost:5173'];
    $this->travel(30)->seconds();
    Auth::forgetGuards();
    $this->postJson($path, $body, $headers)->assertOk()->assertCookieMissing($cookie);
    $this->travel(30)->seconds();
    Auth::forgetGuards();
    $this->postJson($path, [...$body, 'focused' => true], $headers)->assertOk()->assertCookieMissing($cookie);
    $after = DB::table('sessions')->where('id', $session)->first();
    expect($after->last_activity)->toBe($before->last_activity);
    expect($after->payload)->toBe($before->payload);
    Auth::forgetGuards();
    $this->getJson('/api/v1/auth/session')->assertOk()->assertCookie($cookie)->assertJsonPath('state', 'authenticated');
    expect((int) DB::table('sessions')->where('id', $session)->value('last_activity'))->toBeGreaterThan((int) $before->last_activity);
});

it('rejects an expired presence session without revival and retains credential invalidation', function (): void {
    presenceConfiguration();
    Queue::fake();
    $user = presenceAccount();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $id = session()->getId();
    $cookie = config('session.cookie');
    $this->withCredentials()->withCookie($cookie, $id);
    $body = ['client_id' => (string) Str::uuid(), 'focused' => false];
    $path = 'http://localhost:5173/api/v1/realtime/presence';
    $headers = ['Origin' => 'http://localhost:5173'];
    $this->travel((int) config('session.lifetime') + 1)->minutes();
    Auth::forgetGuards();
    app('session')->forgetDrivers();
    app()->forgetInstance('session.store');
    $this->postJson($path, $body, $headers)->assertUnauthorized()->assertCookieMissing($cookie);
    expect(DB::table('sessions')->where('user_id', $user->id)->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)->exists())->toBeFalse();
    $this->travelBack();
    Auth::forgetGuards();
    app('session')->forgetDrivers();
    app()->forgetInstance('session.store');
    $this->withCredentials()->withCookie($cookie, str_repeat('a', 40));
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $newId = session()->getId();
    $this->withCredentials()->withCookie($cookie, $newId);
    $user->forceFill(['password' => Hash::make('new-fixture-password-456')])->save();
    Auth::forgetGuards();
    app('session')->forgetDrivers();
    app()->forgetInstance('session.store');
    $this->postJson($path, $body, $headers)->assertUnauthorized();
    expect(DB::table('sessions')->where('id', $newId)->exists())->toBeFalse();
});

it('aggregates bounded tabs across valid sessions, never broadcasts unchanged pulses, and expires or revokes precisely', function (): void {
    presenceConfiguration();
    Queue::fake();
    $user = presenceAccount();
    $a = str_repeat('a', 40);
    $b = str_repeat('b', 40);
    presenceSession($user, $a);
    presenceSession($user, $b);
    $p = app(Presence::class);
    $id = (string) $user->id;
    $tabA = (string) Str::uuid();
    $tabB = (string) Str::uuid();
    $tabC = (string) Str::uuid();
    expect($p->states([$id])[$id])->toBe('offline');
    expect($p->beat($user, $a, $tabA, true))->toBeTrue();
    expect($p->states([$id])[$id])->toBe('online');
    $this->travel(5)->seconds();
    expect($p->beat($user, $a, $tabB, false))->toBeTrue();
    Queue::assertPushed(SendPresenceInvalidation::class, 1);
    expect($p->states([$id])[$id])->toBe('online');
    $this->travel(5)->seconds();
    expect($p->beat($user, $a, $tabA, false))->toBeTrue();
    expect($p->states([$id])[$id])->toBe('idle');
    Queue::assertPushed(SendPresenceInvalidation::class, 2);
    $this->travel(5)->seconds();
    expect($p->beat($user, $b, $tabC, true))->toBeTrue();
    expect($p->states([$id])[$id])->toBe('online');
    Queue::assertPushed(SendPresenceInvalidation::class, 3);
    DB::table('sessions')->where('id', $b)->delete();
    expect($p->states([$id])[$id])->toBe('idle');
    $this->travel(91)->seconds();
    expect($p->states([$id])[$id])->toBe('offline');
    // A burst of many distinct synthetic tab IDs cannot grow the account map.
    foreach (range(1, 20) as $ignored) {
        $p->beat($user, $a, (string) Str::uuid(), false);
    }
    $records = array_filter(Cache::store('array')->getStore()->all(), fn ($key) => str_starts_with($key, 'portal:presence:') && ! str_ends_with($key, ':notify') && ! str_ends_with($key, ':seen'), ARRAY_FILTER_USE_KEY);
    expect(count($records))->toBe(1);
    $tabs = array_values($records)[0]['value'];
    expect($tabs)->toHaveCount(12);
    expect(json_encode($tabs))->not->toContain($a, $tabA, $tabB, $tabC);
    config(['realtime.presence_store' => 'invalid']);
    expect($p->states([$id])[$id])->toBe('unknown');
    expect($p->beat($user, $a, $tabA, true))->toBeFalse();
});

it('coalesces a rapid trailing focus edge into a single delayed authoritative invalidation', function (): void {
    presenceConfiguration();
    Queue::fake();
    $user = presenceAccount();
    $session = str_repeat('a', 40);
    presenceSession($user, $session);
    $tab = (string) Str::uuid();
    $presence = app(Presence::class);
    $id = (string) $user->id;
    $presence->beat($user, $session, $tab, true);
    $presence->beat($user, $session, $tab, false);
    expect($presence->states([$id])[$id])->toBe('idle');
    Queue::assertPushed(SendPresenceInvalidation::class, 1);
    Queue::assertPushed(SendPresenceInvalidation::class, fn ($job) => $job->delay === 3);
    $this->travel(4)->seconds();
    $presence->beat($user, $session, $tab, true);
    $presence->beat($user, $session, $tab, true);
    expect($presence->states([$id])[$id])->toBe('online');
    Queue::assertPushed(SendPresenceInvalidation::class, 2);
});

it('returns unknown when disabled and rejects non-admitted and over-budget heartbeat requests', function (): void {
    presenceConfiguration();
    Queue::fake();
    $user = presenceAccount();
    $body = ['client_id' => (string) Str::uuid(), 'focused' => false];
    $headers = ['Origin' => 'http://localhost:5173'];
    $path = 'http://localhost:5173/api/v1/realtime/presence';
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    config(['realtime.presence_enabled' => false]);
    $this->postJson($path, $body, $headers)->assertOk()->assertExactJson(['enabled' => false]);
    expect(app(Presence::class)->states([(string) $user->id])[(string) $user->id])->toBe('unknown');
    config(['realtime.presence_enabled' => true]);
    for ($i = 0; $i < 59; $i++) {
        $this->postJson($path, $body, $headers)->assertOk();
    }
    $this->postJson($path, $body, $headers)->assertTooManyRequests();
    expect(app(Presence::class)->states([(string) $user->id])[(string) $user->id])->toBe('idle');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->travel(61)->seconds();
    auth()->forgetGuards();
    $pending = presenceAccount([]);
    $this->postJson('/api/v1/auth/login', ['identifier' => $pending->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $this->postJson($path, $body, $headers)->assertForbidden();
    $this->getJson('/api/v1/realtime/channel')->assertForbidden();
});

it('notifies only existing authorized global Users viewers, never a stale session or unrelated capability', function (): void {
    presenceConfiguration();
    $subject = presenceAccount();
    $viewer = presenceAccount(['admin.console.enter', 'users.view']);
    $unrelated = presenceAccount();
    $revoked = presenceAccount(['admin.console.enter', 'users.view']);
    foreach ([[$subject, 'a'], [$viewer, 'b'], [$unrelated, 'c'], [$revoked, 'd']] as [$user, $char]) {
        presenceSession($user, str_repeat($char, 40));
    }
    $revoked->revokePermissionTo('users.view');
    $broadcast = Mockery::mock(Broadcaster::class);
    $broadcast->shouldReceive('broadcast')->once()->with([Invalidation::channel($viewer, str_repeat('b', 40))], 'portal.invalidate', ['topic' => 'presence', 'version' => 123]);
    Broadcast::shouldReceive('connection')->once()->with('reverb')->andReturn($broadcast);
    DB::enableQueryLog();
    (new SendPresenceInvalidation((string) $subject->id, 123))->handle(app(PortalSession::class), app(Presence::class), app(TeamAccess::class), app(InstallationProfile::class));
    $sessionReads = collect(DB::getQueryLog())->filter(fn ($query) => str_contains(strtolower($query['query']), 'sessions') && str_contains(strtolower($query['query']), 'where'));
    DB::disableQueryLog();
    expect($sessionReads->contains(fn ($query) => in_array(str_repeat('b', 40), $query['bindings'], true)))->toBeTrue();
    expect($sessionReads->contains(fn ($query) => in_array(str_repeat('c', 40), $query['bindings'], true) || in_array(str_repeat('d', 40), $query['bindings'], true)))->toBeFalse();
    DB::table('sessions')->where('id', str_repeat('b', 40))->delete();
    (new SendPresenceInvalidation((string) $subject->id, 124))->handle(app(PortalSession::class), app(Presence::class), app(TeamAccess::class), app(InstallationProfile::class));
});

it('allows exact Team-only session and member presence without cross-team exposure or global policy grants', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    presenceConfiguration();
    Queue::fake();
    $member = presenceAccount([]);
    $viewer = presenceAccount([]);
    $outside = presenceAccount([]);
    $restricted = presenceAccount([]);
    $team = Team::create(['name' => 'Presence fixture', 'description' => '', 'active' => true]);
    $other = Team::create(['name' => 'Other fixture', 'description' => '', 'active' => true]);
    $memberRow = TeamMembership::create(['team_id' => $team->id, 'user_id' => $member->id, 'active' => true, 'team_admin' => true]);
    $viewerRow = TeamMembership::create(['team_id' => $team->id, 'user_id' => $viewer->id, 'active' => true, 'team_admin' => true]);
    TeamMembership::create(['team_id' => $other->id, 'user_id' => $outside->id, 'active' => true, 'team_admin' => true]);
    $restrictedMembership = TeamMembership::create(['team_id' => $team->id, 'user_id' => $restricted->id, 'active' => true, 'team_admin' => false]);
    $restrictedRole = TeamRole::create(['team_id' => $team->id, 'name' => 'Activity only', 'active' => true]);
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $restrictedRole->id, 'permission_key' => 'team.activity.view']);
    TeamRoleAssignment::create(['team_id' => $team->id, 'team_role_id' => $restrictedRole->id, 'membership_id' => $restrictedMembership->id]);

    $this->postJson('/api/v1/auth/login', ['identifier' => $member->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace');
    $this->getJson('/api/v1/realtime/channel')->assertOk()->assertJsonPath('enabled', true);
    $this->postJson('http://localhost:5173/api/v1/realtime/presence', ['client_id' => (string) Str::uuid(), 'focused' => true], ['Origin' => 'http://localhost:5173'])->assertOk()->assertJsonPath('enabled', true);
    $scope = '/api/v1/workspace/'.$team->id.'/members';
    $this->getJson($scope.'/'.$memberRow->id)->assertOk()->assertJsonPath('presence', 'online');
    $this->getJson('/api/v1/users/'.$member->id)->assertForbidden();
    $this->getJson('/api/v1/workspace/'.$other->id.'/members')->assertNotFound();
    $this->getJson($scope.'/'.$viewerRow->id)->assertOk()->assertJsonPath('presence', 'offline');
    $memberSession = session()->getId();
    presenceSession($viewer, str_repeat('v', 40));
    presenceSession($outside, str_repeat('z', 40));
    presenceSession($restricted, str_repeat('r', 40));
    $expected = [Invalidation::channel($member, $memberSession), Invalidation::channel($viewer, str_repeat('v', 40))];
    sort($expected);
    $broadcast = Mockery::mock(Broadcaster::class);
    $broadcast->shouldReceive('broadcast')->once()->withArgs(function ($channels, $event, $payload) use ($expected): bool {
        sort($channels);

        return $channels === $expected && $event === 'portal.invalidate' && $payload === ['topic' => 'presence', 'version' => 123];
    });
    $broadcast->shouldReceive('broadcast')->once()->with([Invalidation::channel($member, $memberSession)], 'portal.invalidate', ['topic' => 'presence', 'version' => 124]);
    Broadcast::shouldReceive('connection')->twice()->with('reverb')->andReturn($broadcast);
    (new SendPresenceInvalidation((string) $member->id, 123))->handle(app(PortalSession::class), app(Presence::class), app(TeamAccess::class), app(InstallationProfile::class));
    // An account may remain online via another context, but historical team
    // membership must not expose it or receive presence invalidations.
    $viewer->givePermissionTo('admin.console.enter');
    expect(app(Presence::class)->beat($viewer, str_repeat('v', 40), (string) Str::uuid(), true))->toBeTrue();
    $lastSeen = Carbon::createFromTimestampUTC(now()->timestamp)->toISOString();
    DB::table('sessions')->where('id', str_repeat('v', 40))->delete();
    $this->getJson($scope.'/'.$viewerRow->id)->assertOk()->assertJsonPath('presence', 'offline')->assertJsonPath('presence_last_seen_at', $lastSeen);
    $viewerRow->update(['active' => false]);
    $this->getJson($scope.'/'.$viewerRow->id)->assertOk()->assertJsonPath('presence', 'unknown')->assertJsonPath('presence_last_seen_at', null);
    (new SendPresenceInvalidation((string) $member->id, 124))->handle(app(PortalSession::class), app(Presence::class), app(TeamAccess::class), app(InstallationProfile::class));
});

it('retains only the accepted presence heartbeat instant after tabs expire and never infers it from login history', function (): void {
    presenceConfiguration();
    Queue::fake();
    $member = presenceAccount();
    $neverSeen = presenceAccount();
    $viewer = presenceAccount(['admin.console.enter', 'users.view']);
    $member->forceFill(['last_sign_in_at' => now()->subDays(3)])->save();
    $neverSeen->forceFill(['last_sign_in_at' => now()->subHour()])->save();
    $id = (string) $member->id;
    $session = str_repeat('h', 40);
    $presence = app(Presence::class);
    presenceSession($member, $session);
    expect($presence->snapshots([$id])[$id])->toBe(['state' => 'offline', 'last_seen_at' => null]);
    $tab = (string) Str::uuid();
    expect($presence->beat($member, $session, $tab, true))->toBeTrue();
    expect($presence->snapshots([$id])[$id])->toBe(['state' => 'online', 'last_seen_at' => null]);
    $this->travel(5)->seconds();
    expect($presence->beat($member, $session, $tab, false))->toBeTrue();
    $seenAt = Carbon::createFromTimestampUTC(now()->timestamp)->toISOString();
    expect($presence->snapshots([$id])[$id])->toBe(['state' => 'idle', 'last_seen_at' => null]);
    $history = array_filter(Cache::store('array')->getStore()->all(), fn ($key) => str_starts_with($key, 'portal:presence:') && str_ends_with($key, ':seen'), ARRAY_FILTER_USE_KEY);
    expect(array_values($history)[0]['value'])->toBe(['at' => now()->timestamp]);
    $this->travel(91)->seconds();
    expect($presence->snapshots([$id])[$id])->toBe(['state' => 'offline', 'last_seen_at' => $seenAt]);
    $this->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)])->actingAs($viewer, 'web');
    $this->getJson('/api/v1/users/'.$member->id)->assertOk()->assertJsonPath('user.presence', 'offline')->assertJsonPath('user.presence_last_seen_at', $seenAt);
    $this->getJson('/api/v1/users?q='.urlencode($member->email))->assertOk()->assertJsonPath('data.0.presence_last_seen_at', $seenAt);
    $this->getJson('/api/v1/users/'.$neverSeen->id)->assertOk()->assertJsonPath('user.presence_last_seen_at', null);
    config(['realtime.presence_enabled' => false]);
    $this->getJson('/api/v1/users/'.$member->id)->assertOk()->assertJsonPath('user.presence', 'unknown')->assertJsonPath('user.presence_last_seen_at', null);
    config(['realtime.presence_enabled' => true]);
    $this->travel(7)->days();
    expect($presence->snapshots([$id])[$id])->toBe(['state' => 'offline', 'last_seen_at' => null]);
});

it('returns dashboard counts only to authorized directory viewers and counts focused accounts once', function (): void {
    presenceConfiguration();
    Queue::fake();
    $viewer = presenceAccount(['admin.console.enter', 'users.view']);
    $online = presenceAccount();
    $idle = presenceAccount();
    $onlineSession = str_repeat('r', 40);
    $idleSession = str_repeat('s', 40);
    presenceSession($online, $onlineSession);
    presenceSession($idle, $idleSession);
    $p = app(Presence::class);
    expect($p->beat($online, $onlineSession, (string) Str::uuid(), true))->toBeTrue();
    expect($p->beat($online, $onlineSession, (string) Str::uuid(), true))->toBeTrue();
    expect($p->beat($idle, $idleSession, (string) Str::uuid(), false))->toBeTrue();
    $this->actingAs($viewer, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)]);
    $response = $this->getJson('/api/v1/dashboard/summary')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
    $response->assertJsonPath('accounts.online', 1)->assertJsonPath('teams', null)->assertJsonPath('pending_invitations', null);
    expect(array_keys($response->json('accounts')))->toBe(['total', 'active', 'online']);
    expect($response->getContent())->not->toContain($online->email, $idle->email, $onlineSession);
    DB::table('sessions')->where('id', $onlineSession)->delete();
    $this->travel(4)->seconds();
    $this->getJson('/api/v1/dashboard/summary')->assertOk()->assertJsonPath('accounts.online', 0);
    config(['realtime.presence_enabled' => false]);
    $this->getJson('/api/v1/dashboard/summary')->assertOk()->assertJsonPath('accounts.online', null);
    $viewer->revokePermissionTo('users.view');
    $this->getJson('/api/v1/dashboard/summary')->assertOk()->assertExactJson(['accounts' => null, 'teams' => null, 'pending_invitations' => null, 'can_review_requests' => false]);
});

it('returns unknown for an incomplete presence cohort instead of counting a partial page', function (): void {
    presenceConfiguration();
    $ids = array_map(strval(...), range(1, Presence::MAX_ACCOUNT_BATCH + 1));
    expect(app(Presence::class)->onlineCount($ids, 'bounded-test'))->toBeNull();
    expect(app(Presence::class)->onlineCount([], 'empty-test'))->toBe(0);
});

it('counts only exact current-team eligible members and denies cross-team or list-only dashboard access', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    presenceConfiguration();
    Queue::fake();
    $viewer = presenceAccount([]);
    $online = presenceAccount([]);
    $outside = presenceAccount([]);
    $restricted = presenceAccount([]);
    $team = Team::create(['name' => 'Dashboard fixture team A', 'description' => '', 'active' => true]);
    $other = Team::create(['name' => 'Dashboard fixture team B', 'description' => '', 'active' => true]);
    foreach ([$viewer, $online] as $user) {
        TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => true]);
    }
    TeamMembership::create(['team_id' => $other->id, 'user_id' => $outside->id, 'active' => true, 'team_admin' => true]);
    $role = TeamRole::create(['team_id' => $team->id, 'name' => 'Scoped activity only', 'active' => true]);
    DB::table('team_role_permissions')->insert(['team_id' => $team->id, 'team_role_id' => $role->id, 'permission_key' => 'team.activity.view']);
    $membership = TeamMembership::create(['team_id' => $team->id, 'user_id' => $restricted->id, 'active' => true, 'team_admin' => false]);
    TeamRoleAssignment::create(['team_id' => $team->id, 'team_role_id' => $role->id, 'membership_id' => $membership->id]);
    $p = app(Presence::class);
    foreach ([$online, $outside] as $index => $user) {
        $id = str_repeat($index === 0 ? 'u' : 'v', 40);
        presenceSession($user, $id);
        expect($p->beat($user, $id, (string) Str::uuid(), true))->toBeTrue();
    }
    $this->actingAs($viewer, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($viewer)]);
    $this->getJson('/api/v1/workspace/'.$team->id.'/dashboard/summary')->assertOk()->assertExactJson(['team_id' => $team->id, 'members' => 3, 'online' => 1]);
    $this->getJson('/api/v1/workspace/'.$other->id.'/dashboard/summary')->assertNotFound();
    $this->getJson('/api/v1/dashboard/summary')->assertForbidden();
    $this->actingAs($restricted, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($restricted)]);
    $this->getJson('/api/v1/workspace/'.$team->id.'/dashboard/summary')->assertForbidden();
});

it('uses the dedicated Redis store without changing the default cache connection', function (): void {
    presenceConfiguration();
    Queue::fake();
    $user = presenceAccount();
    $session = str_repeat('a', 40);
    presenceSession($user, $session);
    $tab = (string) Str::uuid();
    $id = (string) $user->id;
    $presence = app(Presence::class);
    config(['realtime.presence_store' => 'redis']);
    expect(config('cache.stores.redis_ephemeral.connection'))->toBe('ephemeral')
        ->and(config('cache.stores.redis_ephemeral.lock_connection'))->toBe('locks')
        ->and(config('database.redis.options.prefix'))->toStartWith('portal:')
        ->and(config('database.redis.options.prefix'))->not->toContain((string) config('app.key'));
    $connections = array_map(fn (string $name): array => config('database.redis.'.$name), ['default', 'cache', 'ephemeral', 'locks']);
    expect(array_unique(array_column($connections, 'database')))->toHaveCount(4);
    foreach (['host', 'scheme', 'port', 'username', 'password', 'timeout', 'read_write_timeout'] as $field) {
        expect(array_unique(array_column($connections, $field), SORT_REGULAR))->toHaveCount(1);
    }
    expect(config('cache.stores.redis.lock_connection'))->toBe('locks')
        ->and(config('reverb.servers.reverb.scaling.channel'))->toStartWith('portal-reverb:');
    $default = Cache::getDefaultDriver();
    config(['cache.stores.redis_ephemeral.driver' => 'array']);
    expect($presence->beat($user, $session, $tab, true))->toBeTrue()
        ->and($presence->states([$id])[$id])->toBe('online')
        ->and(Cache::getDefaultDriver())->toBe($default)
        ->and(Cache::store('redis_ephemeral')->getStore()->all())->not->toBeEmpty();
});

it('reports unknown and refuses heartbeat during a Redis outage', function (): void {
    presenceConfiguration();
    Queue::fake();
    $user = presenceAccount();
    $session = str_repeat('a', 40);
    presenceSession($user, $session);
    $id = (string) $user->id;
    config(['realtime.presence_store' => 'redis']);
    config(['cache.stores.redis_ephemeral.driver' => 'presence-outage-fixture']);
    Cache::extend('presence-outage-fixture', fn () => throw new RuntimeException('Synthetic Redis outage'));
    $presence = app(Presence::class);
    expect($presence->states([$id])[$id])->toBe('unknown')
        ->and($presence->onlineCount([$id], 'fixture'))->toBeNull()
        ->and($presence->beat($user, $session, (string) Str::uuid(), true))->toBeFalse();
    Queue::assertNothingPushed();
});
