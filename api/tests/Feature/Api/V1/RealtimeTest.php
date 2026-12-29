<?php

use App\Auth\AccessSettings;
use App\Auth\PortalSession;
use App\Jobs\SendRealtimeInvalidation;
use App\Models\User;
use App\Realtime\InvalidationTopic;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Foundation\Testing\RefreshDatabase;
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
        'app.url' => 'http://localhost:5173',
        'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app',
        'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret',
    ]);
    app('session')->forgetDrivers();
}

it('keeps realtime disabled by default and denies unauthenticated and unrelated roles', function (): void {
    $this->getJson('/api/v1/realtime/channel')->assertUnauthorized();
    $user = realtimeActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->getJson('/api/v1/realtime/channel')->assertExactJson(['enabled' => false, 'channel' => null])->assertHeader('Cache-Control', 'no-store, private');
    $this->postJson('/api/v1/auth/logout')->assertNoContent();
    configureRealtime();
    $user->revokePermissionTo(AccessSettings::VIEW);
    auth()->forgetGuards();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'fixture-password-123'])->assertOk();
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $this->getJson('/api/v1/realtime/channel')->assertForbidden();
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
    $job = new SendRealtimeInvalidation((int) $user->id, InvalidationTopic::AccessPolicy, 2);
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
