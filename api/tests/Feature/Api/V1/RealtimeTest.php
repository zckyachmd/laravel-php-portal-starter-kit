<?php

use App\Enums\Installation\TeamsMode;
use App\Enums\Realtime\InvalidationTopic;
use App\Jobs\SendRealtimeInvalidation;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Realtime\Invalidation;
use App\Services\Settings\AccessSettings;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\AuthenticationSettings;
use App\Support\Installation\ProductProfile;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use Spatie\Permission\Models\Permission;

uses(RefreshDatabase::class);

function realtimeActor(bool $viewer = true): User
{
    $user = User::factory()->create(['password' => Hash::make('fixture-password-123')]);
    $user->givePermissionTo(Permission::findOrCreate(PortalSession::ENTRY_PERMISSION, 'web'));
    if ($viewer) {
        $user->givePermissionTo(Permission::findByName(AccessSettings::VIEW, 'web'));
    }

    return $user;
}

function configureRealtime(): void
{
    config([
        'session.driver' => 'database',
        'realtime.enabled' => true,
        'realtime.presence_enabled' => false,
        'app.url' => 'http://localhost:5173',
        'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app',
        'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret',
        'broadcasting.connections.reverb.options.host' => '127.0.0.1',
        'broadcasting.connections.reverb.options.port' => 8080,
        'broadcasting.connections.reverb.options.scheme' => 'http',
        'realtime.public_host' => null,
        'realtime.public_port' => null,
        'realtime.public_scheme' => null,
        'realtime.public_path' => '',
    ]);
    app('session')->forgetDrivers();
}

it('keeps realtime disabled by default and allows own authorization channel without policy-view grants', function (): void {
    $this->getJson('/api/v1/realtime/channel')->assertUnauthorized();
    $user = realtimeActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->getJson('/api/v1/realtime/channel')->assertExactJson(['enabled' => false, 'channel' => null, 'transport' => null])->assertHeader('Cache-Control', 'no-store, private');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    configureRealtime();
    $user->revokePermissionTo(AccessSettings::VIEW);
    auth()->forgetGuards();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $this->getJson('/api/v1/realtime/channel')->assertOk()->assertJsonPath('enabled', true);
});

it('authorizes only exact opaque channel and full origin from current portal session', function (): void {
    configureRealtime();
    $user = realtimeActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $channel = $this->getJson('/api/v1/realtime/channel')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->json('channel');
    expect($channel)->toMatch('/^private-portal\.[a-f0-9]{64}$/');
    expect($this->getJson('/api/v1/realtime/channel')->json('channel') === $channel)->toBeTrue();
    $payload = ['socket_id' => '123.456', 'channel_name' => $channel];
    $r = $this->postJson('http://localhost:5173/api/v1/realtime/channel', $payload, ['Origin' => 'http://localhost:5173']);
    expect($r->getStatusCode() === 200)->toBeTrue($r->getStatusCode() === 403 ? (string) $r->json('message') : 'Unexpected status');
    $r->assertOk()->assertJsonStructure(['auth'])->assertHeader('Cache-Control', 'no-store, private');
    $this->postJson('http://localhost:5173/api/v1/realtime/channel', $payload, ['Origin' => 'http://localhost:9999'])->assertForbidden();
    $this->postJson('http://localhost:5173/api/v1/realtime/channel', [...$payload, 'channel_name' => 'private-portal.'.str_repeat('a', 64)], ['Origin' => 'http://localhost:5173'])->assertForbidden();
    $this->postJson('http://localhost:5173/api/v1/realtime/channel', [...$payload, 'channel_name' => 'public'], ['Origin' => 'http://localhost:5173'])->assertUnprocessable();
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    $this->postJson('http://localhost:5173/api/v1/realtime/channel', $payload, ['Origin' => 'http://localhost:5173'])->assertUnauthorized();
});

it('enqueues only committed policy changes and sends safe version invalidation to valid sessions', function (): void {
    configureRealtime();
    $user = realtimeActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $channel = $this->getJson('/api/v1/realtime/channel')->assertOk()->json('channel');
    Queue::fake();
    DB::beginTransaction();
    app(AccessSettings::class)->change($user, false, true, true, 1);
    Queue::assertNothingPushed();
    DB::rollBack();
    Queue::assertNothingPushed();
    DB::transaction(fn () => app(AccessSettings::class)->change($user, false, true, true, 1));
    Queue::assertPushedOn('realtime', SendRealtimeInvalidation::class);
    $job = new SendRealtimeInvalidation((string) $user->id, InvalidationTopic::AccessPolicy, 2);
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->once()->with([$channel], 'portal.invalidate', ['topic' => 'access-policy', 'version' => 2]);
    Broadcast::shouldReceive('connection')->once()->with('reverb')->andReturn($broadcaster);
    $job->handle(app(PortalSession::class));
    $user->revokePermissionTo(AccessSettings::VIEW);
    $job->handle(app(PortalSession::class));
    $user->givePermissionTo(AccessSettings::VIEW);
    DB::table('sessions')->where('user_id', $user->id)->delete();
    $job->handle(app(PortalSession::class));
});

it('drops disabled jobs and retains authoritative settings reads if delivery unavailable', function (): void {
    $user = realtimeActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    Queue::fake();
    DB::transaction(fn () => app(AccessSettings::class)->change($user, false, true, true, 1));
    Queue::assertNothingPushed();
    $this->getJson('/api/v1/settings/access-registration')->assertOk()->assertJsonPath('version', 2);
});

it('exposes only a safe public endpoint and fails closed on an unrelated host or scheme', function (): void {
    configureRealtime();
    $user = realtimeActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $descriptor = $this->getJson('/api/v1/realtime/channel')->assertOk()->json();
    expect($descriptor['transport'])->toBe(['key' => 'fixture-key', 'host' => '127.0.0.1', 'port' => 8080, 'scheme' => 'http', 'path' => '']);
    expect(json_encode($descriptor))->not->toContain('fixture-secret', 'fixture-app');
    config(['realtime.public_host' => 'unrelated.example.test']);
    $this->getJson('/api/v1/realtime/channel')->assertExactJson(['enabled' => false, 'channel' => null, 'transport' => null]);
    config(['realtime.public_host' => '127.0.0.1', 'realtime.public_scheme' => 'https']);
    $this->getJson('/api/v1/realtime/channel')->assertExactJson(['enabled' => false, 'channel' => null, 'transport' => null]);
});

it('notifies both current authorized App Console viewers but not unrelated or stale fixtures', function (): void {
    configureRealtime();
    $actor = realtimeActor();
    $other = realtimeActor();
    $denied = realtimeActor(false);
    $stale = realtimeActor();
    // Synthetic database session fixtures only; no existing account or live device.
    $sessionIds = ['a'.str_repeat('a', 39), 'b'.str_repeat('b', 39), 'c'.str_repeat('c', 39), 'd'.str_repeat('d', 39)];
    foreach ([$actor, $other, $denied, $stale] as $i => $user) {
        DB::table('sessions')->insert([
            'id' => $sessionIds[$i], 'user_id' => $user->id,
            'payload' => base64_encode(json_encode([
                Auth::guard('web')->getName() => $user->id,
                'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user),
            ], JSON_THROW_ON_ERROR)),
            'last_activity' => $i === 3 ? now()->subDays(2)->timestamp : now()->timestamp,
        ]);
    }
    $other->givePermissionTo(AuthenticationSettings::VIEW);
    $expected = [Invalidation::channel($actor, $sessionIds[0]), Invalidation::channel($other, $sessionIds[1])];
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->once()->with($expected, 'portal.invalidate', ['topic' => 'access-policy', 'version' => 2]);
    $broadcaster->shouldReceive('broadcast')->once()->with([Invalidation::channel($other, $sessionIds[1])], 'portal.invalidate', ['topic' => 'mfa-policy', 'version' => 3]);
    Broadcast::shouldReceive('connection')->twice()->with('reverb')->andReturn($broadcaster);
    (new SendRealtimeInvalidation((string) $actor->id, InvalidationTopic::AccessPolicy, 2))->handle(app(PortalSession::class));
    (new SendRealtimeInvalidation((string) $actor->id, InvalidationTopic::MfaPolicy, 3))->handle(app(PortalSession::class));
});

it('allows only the own authorization channel for a Team-only session without App Console policy grants', function (): void {
    if (ProductProfile::teamsMode() !== TeamsMode::TeamWorkspace) {
        $this->markTestSkipped('TeamWorkspace required.');
    }
    configureRealtime();
    $user = User::factory()->create(['password' => Hash::make('fixture-password-123')]);
    $team = Team::create(['name' => 'Realtime fixture team', 'description' => '', 'active' => true]);
    TeamMembership::create(['team_id' => $team->id, 'user_id' => $user->id, 'active' => true, 'team_admin' => true]);
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('state', 'team_workspace');
    $this->getJson('/api/v1/realtime/channel')->assertOk()->assertJsonPath('enabled', true);
});

it('sends public application presentation hints to admitted non-management clients without expanding policy grants', function (): void {
    configureRealtime();
    $actor = realtimeActor(false);
    $actor->givePermissionTo(ApplicationSettings::VIEW);
    $other = realtimeActor(false);
    $stale = realtimeActor(false);
    $sessions = [str_repeat('a', 40), str_repeat('b', 40), str_repeat('c', 40)];
    foreach ([$actor, $other, $stale] as $index => $user) {
        DB::table('sessions')->insert([
            'id' => $sessions[$index], 'user_id' => $user->id,
            'payload' => base64_encode(json_encode([
                Auth::guard('web')->getName() => $user->id,
                'portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user),
            ], JSON_THROW_ON_ERROR)),
            'last_activity' => $index === 2 ? now()->subDays(2)->timestamp : now()->timestamp,
        ]);
    }
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->once()->with([Invalidation::channel($actor, $sessions[0])], 'portal.invalidate', ['topic' => 'application-policy', 'version' => 2]);
    $broadcaster->shouldReceive('broadcast')->once()->with([Invalidation::channel($other, $sessions[1])], 'portal.invalidate', ['topic' => 'application-presentation', 'version' => 2]);
    Broadcast::shouldReceive('connection')->twice()->with('reverb')->andReturn($broadcaster);
    (new SendRealtimeInvalidation((string) $actor->id, InvalidationTopic::ApplicationPolicy, 2))->handle(app(PortalSession::class));
    expect($other->hasPermissionTo(ApplicationSettings::VIEW))->toBeFalse();
});

it('publishes the application revision only after a committed palette save', function (): void {
    configureRealtime();
    $actor = realtimeActor(false);
    $settings = app(ApplicationSettings::class);
    $current = $settings->current();
    $values = Arr::only($current, ['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'locale_locked', 'timezone_locked']);
    $palette = $current['palette'];
    $palette['template'] = 'mist';
    Queue::fake();
    DB::beginTransaction();
    $settings->change($actor, $values, $current['version'], palette: $palette);
    Queue::assertNothingPushed();
    DB::rollBack();
    Queue::assertNothingPushed();
    DB::transaction(fn () => $settings->change($actor, $values, $current['version'], palette: $palette));
    Queue::assertPushed(SendRealtimeInvalidation::class, fn (SendRealtimeInvalidation $job) => $job->topic === InvalidationTopic::ApplicationPolicy->value && $job->version === $current['version'] + 1);
});
