<?php

use App\Enums\Notifications\Push\NativeNoticeKind;
use App\Jobs\SendAccountPushTest;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Notifications\Push\BrowserPushDelivery;
use App\Services\Notifications\Push\NativeNoticeContent;
use App\Services\Notifications\Push\PushDelivery;
use App\Services\Notifications\Push\PushEndpoint;
use App\Services\Notifications\PushSubscriptions;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\CurlFactory;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Promise\FulfilledPromise;
use GuzzleHttp\Psr7\HttpFactory;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Minishlink\WebPush\MessageSentReport;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\VAPID;
use Minishlink\WebPush\WebPush;
use Psr\Log\NullLogger;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    setForceMfaFixture(false);
});

function pushActor(): User
{
    $actor = User::factory()->create();
    $actor->givePermissionTo(PortalSession::ENTRY_PERMISSION);

    return $actor->refresh();
}

function pushConfiguration(): array
{
    $keys = VAPID::createVapidKeys();
    config(['session.driver' => 'database', 'webpush.enabled' => true, 'webpush.subject' => 'mailto:push@example.test', 'webpush.public_key' => $keys['publicKey'], 'webpush.private_key' => $keys['privateKey']]);

    return $keys;
}

function pushSession(User $user): string
{
    $id = Str::random(40);
    DB::table('sessions')->insert(['id' => $id, 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);

    return $id;
}

function pushRequest(User $user, string $sessionId): Request
{
    $request = Request::create('/synthetic');
    $session = new Store('push-fixture', new ArraySessionHandler(120), $sessionId);
    $session->start();
    $session->put('portal.credential_proof', app(PortalSession::class)->credentialFingerprint($user));
    $request->setLaravelSession($session);

    return $request;
}

function pushSubscription(string $suffix): array
{
    $keys = VAPID::createVapidKeys();

    return ['endpoint' => 'https://fcm.googleapis.com/fcm/send/fixture-'.$suffix, 'keys' => ['p256dh' => $keys['publicKey'], 'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=')]];
}

function pushNotice(User $user): string
{
    $id = (string) Str::uuid7();
    DB::table('account_notices')->insert(['id' => $id, 'user_id' => $user->id, 'type' => 'account.password_changed', 'created_at' => now(), 'read_at' => null]);

    return $id;
}

it('defaults disabled, returns only own capability, and requires normal account admission', function (): void {
    config(['webpush.enabled' => false]);
    $this->getJson('/api/v1/account/web-push')->assertUnauthorized();
    $user = pushActor();
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    $this->getJson('/api/v1/account/web-push')->assertOk()->assertExactJson(['account_id' => (string) $user->id, 'access_revision' => $user->access_revision, 'available' => false, 'public_key' => null, 'subscribed' => false, 'renewable' => false]);
    $this->postJson('/api/v1/account/web-push', ['account_id' => (string) $user->id, ...pushSubscription('disabled')])->assertServiceUnavailable();
    $this->postJson('/api/v1/account/web-push', ['account_id' => '01957d3c-d955-7a2d-9a2e-9d782e123457', ...pushSubscription('mismatch')])->assertConflict();
    $this->deleteJson('/api/v1/account/web-push', ['account_id' => (string) $user->id])->assertNoContent();
    $this->assertDatabaseCount('push_subscriptions', 0);
});

it('allows only valid vendor endpoints and globally routable IPv4 addresses', function (): void {
    expect(PushEndpoint::host('https://fcm.googleapis.com/fcm/send/synthetic'))->toBe('fcm.googleapis.com');
    expect(PushEndpoint::host('https://web.push.apple.com/synthetic'))->toBe('web.push.apple.com');
    expect(PushEndpoint::host('https://updates.push.services.mozilla.com/wpush/v2/synthetic'))->toBe('updates.push.services.mozilla.com');
    foreach (['http://fcm.googleapis.com/synthetic', 'https://example.test/synthetic', 'https://fcm.googleapis.com:8443/synthetic', 'https://fcm.googleapis.com/synthetic#fragment', 'https://fcm.googleapis.com/synthetic'] as $invalid) {
        expect(PushEndpoint::host($invalid))->toBeNull();
    }
    expect(PushEndpoint::publicIpv4('127.0.0.1'))->toBeFalse();
    expect(PushEndpoint::publicIpv4('10.0.0.1'))->toBeFalse();
    expect(PushEndpoint::publicIpv4('192.0.2.1'))->toBeFalse();
    expect(PushEndpoint::publicIpv4('8.8.8.8'))->toBeTrue();
});

it('prepares the production Guzzle cURL transport without contacting the provider', function (): void {
    $client = (new ReflectionMethod(BrowserPushDelivery::class, 'client'))->invoke(null, 'fcm.googleapis.com', '192.0.2.1');
    $stack = $client->getConfig('handler');
    $factory = new CurlFactory(0);
    $prepared = false;
    // Run Guzzle's real option validation and handle setup, but never execute cURL.
    $stack->setHandler(function ($request, array $options) use ($factory, &$prepared): FulfilledPromise {
        expect($options['proxy'])->toBe('');
        expect($options['verify'])->toBeTrue();
        expect($options['curl'])->toBe([CURLOPT_RESOLVE => ['fcm.googleapis.com:443:192.0.2.1']]);
        $handle = $factory->create($request, $options);
        $factory->release($handle);
        $prepared = true;

        return new FulfilledPromise(new Response(201));
    });
    expect($client->getConfig('allow_redirects'))->toBeFalse();
    $response = $client->sendRequest(new GuzzleHttp\Psr7\Request('POST', 'https://fcm.googleapis.com/fcm/send/fixture-no-network'));
    expect($response->getStatusCode())->toBe(201);
    expect($prepared)->toBeTrue();
});

it('classifies only the provider response class and prepares encrypted test traffic using a mock PSR client', function (): void {
    $request = new GuzzleHttp\Psr7\Request('POST', 'https://fcm.googleapis.com/fcm/send/fixture-report');
    foreach ([
        [null, false, 'network_unavailable'],
        [201, true, 'accepted'],
        [302, true, 'provider_other_response'],
        [400, false, 'provider_bad_request'],
        [401, false, 'provider_auth_error'],
        [403, false, 'provider_auth_error'],
        [429, false, 'provider_rate_limited'],
        [418, false, 'provider_client_error'],
        [410, false, 'expired'],
        [503, false, 'provider_server_error'],
    ] as [$code, $success, $expected]) {
        $report = new MessageSentReport($request, $code === null ? null : new Response($code), $success, 'untrusted diagnostic text');
        expect(BrowserPushDelivery::classifyReport($report))->toBe($expected);
    }

    $history = [];
    $handler = HandlerStack::create(new MockHandler([new Response(201)]));
    $handler->push(Middleware::history($history));
    $factory = new HttpFactory;
    $keys = VAPID::createVapidKeys();
    $push = new WebPush(
        ['VAPID' => ['subject' => 'mailto:fixture@example.test', ...$keys]],
        ['TTL' => 60, 'urgency' => 'normal', 'topic' => 'portal-test'],
        new Client(['handler' => $handler, 'allow_redirects' => false, 'verify' => true, 'proxy' => '']),
        $factory, $factory, logger: new NullLogger,
    );
    $report = $push->sendOneNotification(Subscription::create([...pushSubscription('mock-transport'), 'contentEncoding' => 'aes128gcm']), '{"version":1,"kind":"test"}');
    expect(BrowserPushDelivery::classifyReport($report))->toBe('accepted');
    expect($history)->toHaveCount(1);
    $sent = $history[0]['request'];
    expect($sent->getHeaderLine('TTL'))->toBe('60');
    expect($sent->getHeaderLine('Topic'))->toBe('portal-test');
    expect($sent->getHeaderLine('Content-Encoding'))->toBe('aes128gcm');
    expect((string) $sent->getBody())->not->toContain('{"version":1,"kind":"test"}');
});

it('binds encrypted browser subscription to exact current account session and disallows transfer', function (): void {
    $keys = pushConfiguration();
    $user = pushActor();
    $other = pushActor();
    $session = pushSession($user);
    $otherSession = pushSession($other);
    $subscription = pushSubscription('owned');
    $service = app(PushSubscriptions::class);
    $service->register($user, pushRequest($user, $session), $subscription);
    expect($service->status($user, $session))->toBe(['account_id' => (string) $user->id, 'access_revision' => $user->access_revision, 'available' => true, 'public_key' => $keys['publicKey'], 'subscribed' => true, 'renewable' => false]);
    expect($service->status($other, $otherSession)['subscribed'])->toBeFalse();
    $row = DB::table('push_subscriptions')->first();
    expect($row->encrypted_subscription)->not->toContain($subscription['endpoint'], $subscription['keys']['auth'], $session);
    expect(fn () => $service->register($other, pushRequest($other, $otherSession), $subscription))->toThrow(HttpException::class);
    $service->unregister($other, $otherSession);
    expect($service->status($user, $session)['subscribed'])->toBeTrue();
    $service->unregister($user, $session);
    $this->assertDatabaseCount('push_subscriptions', 0);
});

it('delivers existing unread inbox notice only to active same-account sessions and removes expired subscriptions', function (): void {
    pushConfiguration();
    $actor = pushActor();
    $other = pushActor();
    $session = pushSession($actor);
    $otherSession = pushSession($other);
    $service = app(PushSubscriptions::class);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('actor'));
    $service->register($other, pushRequest($other, $otherSession), pushSubscription('other'));
    $delivery = new class implements PushDelivery
    {
        public array $endpoints = [];

        public string $outcome = 'accepted';

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->endpoints[] = $subscription['endpoint'];

            return $this->outcome;
        }
    };
    $notice = pushNotice($actor);
    $service->deliverNotice($notice, $delivery);
    expect($delivery->endpoints)->toBe(['https://fcm.googleapis.com/fcm/send/fixture-actor']);
    DB::table('account_notices')->where('id', $notice)->update(['read_at' => now()]);
    $service->deliverNotice($notice, $delivery);
    expect($delivery->endpoints)->toHaveCount(1);
    DB::table('sessions')->where('id', $session)->delete();
    $service->deliverNotice(pushNotice($actor), $delivery);
    expect($delivery->endpoints)->toHaveCount(1);
    $this->assertDatabaseMissing('push_subscriptions', ['user_id' => $actor->id]);
    $delivery->outcome = 'expired';
    $service->deliverNotice(pushNotice($other), $delivery);
    expect($delivery->endpoints)->toHaveCount(2);
    $this->assertDatabaseCount('push_subscriptions', 0);
});

it('stops delivery after access revision changes but preserves dormant consent for exact browser renewal', function (): void {
    pushConfiguration();
    $actor = pushActor();
    $service = app(PushSubscriptions::class);
    $session = pushSession($actor);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('revision'));
    $actor->forceFill(['access_revision' => $actor->access_revision + 1])->save();
    $delivery = new class implements PushDelivery
    {
        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            throw new RuntimeException('Synthetic delivery must not be called.');
        }
    };
    expect($service->status($actor, $session)['subscribed'])->toBeFalse();
    expect($service->status($actor, $session)['renewable'])->toBeTrue();
    expect($service->hasEligibleDevice($actor))->toBeFalse();
    $service->deliverNotice(pushNotice($actor), $delivery);
    $this->assertDatabaseCount('push_subscriptions', 1);
});

it('removes browser authority after authenticator state changes without exposing the secret', function (): void {
    pushConfiguration();
    $actor = pushActor();
    $session = pushSession($actor);
    $service = app(PushSubscriptions::class);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('factor-change'));
    $actor->forceFill(['two_factor_secret' => encrypt('synthetic-factor'), 'two_factor_confirmed_at' => now()])->save();
    expect($service->status($actor, $session)['subscribed'])->toBeFalse();
    expect(fn () => $service->register($actor, pushRequest($actor, $session), pushSubscription('factor-change')))->toThrow(HttpException::class);
});

it('queues an explicit test for the enrolled session only and prevents duplicate test delivery', function (): void {
    pushConfiguration();
    Queue::fake([SendAccountPushTest::class]);
    $actor = pushActor();
    $other = pushActor();
    $session = pushSession($actor);
    $otherSession = pushSession($actor);
    $otherAccountSession = pushSession($other);
    $service = app(PushSubscriptions::class);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('test-current'));
    $service->register($actor, pushRequest($actor, $otherSession), pushSubscription('test-other-device'));
    $service->register($other, pushRequest($other, $otherAccountSession), pushSubscription('test-other-account'));
    $service->queueTest($actor, pushRequest($actor, $session));
    $notice = DB::table('account_notices')->where('type', 'account.push_test')->first();
    expect($notice->user_id)->toEqual($actor->id);
    $registration = DB::table('push_subscriptions')->where('endpoint_hash', hash('sha256', 'https://fcm.googleapis.com/fcm/send/fixture-test-current'))->first();
    Queue::assertPushed(SendAccountPushTest::class, fn (SendAccountPushTest $job) => $job->noticeId === $notice->id && $job->registrationId === $registration->id);
    $this->assertDatabaseCount('account_notices', 1);
    expect(fn () => $service->queueTest($actor, pushRequest($actor, $session)))->toThrow(HttpException::class);
    Queue::assertPushed(SendAccountPushTest::class, 1);
    $delivery = new class implements PushDelivery
    {
        public array $endpoints = [];

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->endpoints[] = $subscription['endpoint'];

            return 'accepted';
        }
    };
    $service->deliverNotice($notice->id, $delivery);
    expect($delivery->endpoints)->toBe([]);
    $service->deliverTest($notice->id, $registration->id, $delivery);
    $service->deliverTest($notice->id, $registration->id, $delivery);
    expect($delivery->endpoints)->toBe(['https://fcm.googleapis.com/fcm/send/fixture-test-current']);
});

it('returns only a short-lived own-device test result and never claims browser display', function (string $transport, string $status, ?string $reason): void {
    pushConfiguration();
    Queue::fake([SendAccountPushTest::class]);
    $actor = pushActor();
    $other = pushActor();
    $session = pushSession($actor);
    $otherSession = pushSession($actor);
    $service = app(PushSubscriptions::class);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('result-current'));
    $service->register($actor, pushRequest($actor, $otherSession), pushSubscription('result-other-device'));
    $receipt = $service->queueTest($actor, pushRequest($actor, $session));
    expect($receipt['status'])->toBe('queued');
    $id = $receipt['id'];
    $registration = DB::table('push_subscriptions')->where('endpoint_hash', hash('sha256', 'https://fcm.googleapis.com/fcm/send/fixture-result-current'))->first();
    expect($service->testResult($actor, $session, $id))->toBe(['id' => $id, 'status' => 'queued']);
    expect(fn () => $service->testResult($actor, $otherSession, $id))->toThrow(HttpException::class);
    expect(fn () => $service->testResult($other, $session, $id))->toThrow(HttpException::class);
    $delivery = new class($transport) implements PushDelivery
    {
        public int $calls = 0;

        public array $testFlags = [];

        public function __construct(private string $outcome) {}

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->calls++;
            $this->testFlags[] = $content->kind === NativeNoticeKind::Test;

            return $this->outcome;
        }
    };
    $service->deliverTest($id, $registration->id, $delivery);
    $service->deliverTest($id, $registration->id, $delivery);
    expect($delivery->calls)->toBe(1);
    expect($delivery->testFlags)->toBe([true]);
    expect($service->testResult($actor, $session, $id))->toBe(['id' => $id, 'status' => $status, ...($reason ? ['reason' => $reason] : [])]);
    if ($transport === 'expired') {
        $this->assertDatabaseMissing('push_subscriptions', ['id' => $registration->id]);
    }
    $service->register($actor, pushRequest($actor, $session), pushSubscription('result-replaced'));
    expect(fn () => $service->testResult($actor, $session, $id))->toThrow(HttpException::class);
    $this->travel(6)->minutes();
    expect(fn () => $service->testResult($actor, $session, $id))->toThrow(HttpException::class);
})->with([
    ['accepted', 'provider_accepted', null],
    ['unavailable', 'unavailable', 'unavailable'],
    ['dns_unavailable', 'unavailable', 'dns_unavailable'],
    ['network_unavailable', 'unavailable', 'network_unavailable'],
    ['provider_bad_request', 'unavailable', 'provider_bad_request'],
    ['provider_auth_error', 'unavailable', 'provider_auth_error'],
    ['provider_rate_limited', 'unavailable', 'provider_rate_limited'],
    ['provider_client_error', 'unavailable', 'provider_client_error'],
    ['configuration_unavailable', 'unavailable', 'configuration_unavailable'],
    ['preparation_unavailable', 'unavailable', 'preparation_unavailable'],
    ['provider_server_error', 'unavailable', 'provider_server_error'],
    ['expired', 'expired', null],
]);

it('does not deliver a queued test after logout or registration replacement', function (): void {
    pushConfiguration();
    Queue::fake([SendAccountPushTest::class]);
    $actor = pushActor();
    $session = pushSession($actor);
    $service = app(PushSubscriptions::class);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('test-replaced'));
    $service->queueTest($actor, pushRequest($actor, $session));
    $id = DB::table('push_subscriptions')->where('user_id', $actor->id)->value('id');
    $notice = DB::table('account_notices')->where('type', 'account.push_test')->value('id');
    $service->unregister($actor, $session);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('test-new'));
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    $service->deliverTest($notice, $id, $delivery);
    expect($delivery->calls)->toBe(0);
    DB::table('sessions')->where('id', $session)->delete();
    $service->deliverTest($notice, DB::table('push_subscriptions')->where('user_id', $actor->id)->value('id'), $delivery);
    expect($delivery->calls)->toBe(0);
});

it('requires the own current account and exact input for test notification requests', function (): void {
    Queue::fake([SendAccountPushTest::class]);
    pushConfiguration();
    $this->postJson('/api/v1/account/web-push/test', ['account_id' => '1'])->assertUnauthorized();
    $user = pushActor();
    $this->actingAs($user, 'web')->withSession(['portal.credential_proof' => app(PortalSession::class)->credentialFingerprint($user)]);
    $this->postJson('/api/v1/account/web-push/test', ['account_id' => '01957d3c-d955-7a2d-9a2e-9d782e123457'])->assertConflict();
    $this->postJson('/api/v1/account/web-push/test', ['account_id' => (string) $user->id, 'endpoint' => 'https://example.test'])->assertUnprocessable();
    $this->postJson('/api/v1/account/web-push/test', ['account_id' => (string) $user->id])->assertConflict();
    Queue::assertNothingPushed();
    $this->assertDatabaseCount('account_notices', 0);
});

it('atomically records an own test notice and encrypted database job without executing a transport', function (): void {
    pushConfiguration();
    $user = pushActor();
    $session = pushSession($user);
    $service = app(PushSubscriptions::class);
    $service->register($user, pushRequest($user, $session), pushSubscription('test-encrypted-job'));
    $service->queueTest($user, pushRequest($user, $session));
    $notice = DB::table('account_notices')->where('type', 'account.push_test')->first();
    $registration = DB::table('push_subscriptions')->where('user_id', $user->id)->first();
    $job = DB::table('jobs')->where('queue', 'default')->first();
    expect($job)->not->toBeNull();
    $payload = json_decode($job->payload, true, flags: JSON_THROW_ON_ERROR);
    expect($payload['displayName'])->toBe(SendAccountPushTest::class);
    expect($job->payload)->not->toContain($notice->id, $registration->id, $session, 'fixture-test-encrypted-job');
    $this->assertDatabaseCount('account_notices', 1);
    $this->assertDatabaseCount('jobs', 1);
});

it('rejects queued test delivery when the exact account credential or authorization changes', function (string $change): void {
    pushConfiguration();
    Queue::fake([SendAccountPushTest::class]);
    $actor = pushActor();
    $session = pushSession($actor);
    $service = app(PushSubscriptions::class);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('revocation-test'));
    $service->queueTest($actor, pushRequest($actor, $session));
    $notice = DB::table('account_notices')->where('type', 'account.push_test')->value('id');
    $registration = DB::table('push_subscriptions')->where('user_id', $actor->id)->value('id');

    if ($change === 'access_revision') {
        $actor->increment('access_revision');
    } elseif ($change === 'credential') {
        $actor->increment('auth_security_version');
    } else {
        $actor->revokePermissionTo(PortalSession::ENTRY_PERMISSION);
    }
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    $service->deliverTest($notice, $registration, $delivery);
    expect($delivery->calls)->toBe(0);
})->with(['access_revision', 'credential', 'entry_permission']);

it('accepts an HTTP test request only from an enrolled current browser and reports queued not delivered', function (): void {
    pushConfiguration();
    app('session')->forgetDrivers();
    Queue::fake();
    $user = pushActor();
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'password'])->assertOk();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $body = ['account_id' => (string) $user->id];
    $this->postJson('/api/v1/account/web-push', [...$body, ...pushSubscription('http-test-enrolled')])->assertNoContent();
    $this->getJson('/api/v1/account/web-push')->assertOk()->assertJsonPath('subscribed', true);
    $receipt = $this->postJson('/api/v1/account/web-push/test', $body)->assertStatus(202)
        ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('status', 'queued')->json();
    $notice = DB::table('account_notices')->where('type', 'account.push_test')->first();
    $registration = DB::table('push_subscriptions')->where('user_id', $user->id)->first();
    expect($receipt['id'])->toBe($notice->id);
    $this->getJson('/api/v1/account/web-push/test/'.$receipt['id'])->assertOk()
        ->assertHeader('Cache-Control', 'no-store, private')->assertExactJson(['id' => $receipt['id'], 'status' => 'queued']);
    $this->getJson('/api/v1/account/web-push/test/'.Str::uuid7())->assertNotFound();
    Queue::assertPushed(SendAccountPushTest::class, fn (SendAccountPushTest $job) => $job->noticeId === $notice->id && $job->registrationId === $registration->id);
    $this->postJson('/api/v1/account/web-push/test', $body)->assertTooManyRequests()->assertHeader('Retry-After', '60');
    Queue::assertPushed(SendAccountPushTest::class, 1);
    $this->getJson('/api/v1/account/notifications')->assertOk()->assertJsonPath('items.0.type', 'account.push_test')
        ->assertJsonPath('items.0.id', $notice->id)->assertJsonPath('unread_count', 1);
});

it('discards a test notice after its short delivery lifetime without invoking transport', function (): void {
    pushConfiguration();
    Queue::fake();
    $actor = pushActor();
    $session = pushSession($actor);
    $service = app(PushSubscriptions::class);
    $service->register($actor, pushRequest($actor, $session), pushSubscription('test-expired-notice'));
    $service->queueTest($actor, pushRequest($actor, $session));
    $notice = DB::table('account_notices')->where('type', 'account.push_test')->value('id');
    $registration = DB::table('push_subscriptions')->where('user_id', $actor->id)->value('id');
    DB::table('account_notices')->where('id', $notice)->update(['created_at' => now()->subMinutes(6)]);
    $delivery = new class implements PushDelivery
    {
        public int $calls = 0;

        public function send(array $subscription, array $credentials, NativeNoticeContent $content): string
        {
            $this->calls++;

            return 'accepted';
        }
    };
    $service->deliverTest($notice, $registration, $delivery);
    expect($delivery->calls)->toBe(0);
});

it('renews only the exact current session consent after a role revision and preserves independent devices', function (): void {
    pushConfiguration();
    $actor = pushActor();
    $other = pushActor();
    $service = app(PushSubscriptions::class);
    $firstSession = pushSession($actor);
    $secondSession = pushSession($actor);
    $otherSession = pushSession($other);
    $first = pushSubscription('renew-first');
    $second = pushSubscription('renew-second');
    $service->register($actor, pushRequest($actor, $firstSession), $first);
    $service->register($actor, pushRequest($actor, $secondSession), $second);
    $row = fn (array $subscription) => DB::table('push_subscriptions')->where('endpoint_hash', hash('sha256', $subscription['endpoint']))->first();
    $original = $row($first);
    $otherOriginal = $row($second);
    $actor->increment('access_revision');
    $revision = $actor->access_revision;
    $request = pushRequest($actor, $firstSession);
    expect($service->status($actor, $firstSession)['renewable'])->toBeTrue();
    expect($service->status($other, $otherSession)['renewable'])->toBeFalse();
    expect(fn () => $service->register($actor, $request, $first, $revision - 1))->toThrow(HttpException::class);
    expect(fn () => $service->register($actor, pushRequest($actor, $secondSession), $first, $revision))->toThrow(HttpException::class);
    expect(fn () => $service->register($actor, pushRequest($actor, $secondSession), $first))->toThrow(HttpException::class);
    expect(fn () => $service->register($other, pushRequest($other, $otherSession), $first, $other->access_revision))->toThrow(HttpException::class);
    expect(fn () => $service->register($actor, $request, [...$first, 'keys' => $second['keys']], $revision))->toThrow(HttpException::class);
    expect(fn () => $service->register($actor, $request, pushSubscription('renew-unknown'), $revision))->toThrow(HttpException::class);
    $priorNotice = pushNotice($actor);
    usleep(2000);
    $service->register($actor, $request, $first, $revision);
    $renewed = $row($first);
    expect($renewed->id)->not->toBe($original->id);
    expect($renewed->encrypted_subscription)->toBe($original->encrypted_subscription);
    expect($renewed->expires_at)->toBe($original->expires_at);
    expect((int) $renewed->access_revision)->toBe($revision);
    expect((new ReflectionMethod(PushSubscriptions::class, 'registrationPredatesNotice'))->invoke($service, $renewed->id, $priorNotice))->toBeFalse();
    expect($row($second)->id)->toBe($otherOriginal->id);
    expect($service->status($actor, $secondSession)['renewable'])->toBeTrue();
    expect($service->status($actor, $firstSession)['subscribed'])->toBeTrue();
    expect($service->status($actor, $firstSession)['renewable'])->toBeFalse();
    // Two tabs with the same subscription do not rotate the receipt twice.
    $service->register($actor, $request, $first, $revision);
    expect($row($first)->id)->toBe($renewed->id);
    $service->register($actor, pushRequest($actor, $secondSession), $second, $revision);
    expect($service->status($actor, $secondSession)['subscribed'])->toBeTrue();
    $this->assertDatabaseCount('push_subscriptions', 2);
    // Disable wins: no stale consent remains to renew and it cannot be recreated.
    $service->unregister($actor, $firstSession);
    expect(fn () => $service->register($actor, $request, $first, $revision))->toThrow(HttpException::class);
    $this->assertDatabaseCount('push_subscriptions', 1);
});

it('cannot renew a revoked session, changed credential, authentication policy, VAPID or expired consent', function (string $change): void {
    pushConfiguration();
    $actor = pushActor();
    $service = app(PushSubscriptions::class);
    $session = pushSession($actor);
    $subscription = pushSubscription('nonrenewable');
    $service->register($actor, pushRequest($actor, $session), $subscription);
    $actor->increment('access_revision');
    match ($change) {
        'revoked session' => DB::table('sessions')->where('id', $session)->delete(),
        'credential' => $actor->increment('auth_security_version'),
        'auth policy' => DB::table('settings_revisions')->where('domain', 'authentication')->increment('version'),
        'vapid' => pushConfiguration(),
        'expiry' => DB::table('push_subscriptions')->update(['expires_at' => now()->subSecond()]),
        'access denied' => $actor->revokePermissionTo(PortalSession::ENTRY_PERMISSION),
        'deactivated' => $actor->forceFill(['deactivated_at' => now()])->save(),
    };
    expect($service->status($actor, $session)['renewable'])->toBeFalse();
    expect(fn () => $service->register($actor, pushRequest($actor, $session), $subscription, $actor->access_revision))->toThrow(HttpException::class);
})->with(['revoked session', 'credential', 'auth policy', 'vapid', 'expiry', 'access denied', 'deactivated']);

it('revalidates prior consent through the authenticated existing HTTP endpoint without sending a notice', function (): void {
    pushConfiguration();
    app('session')->forgetDrivers();
    Queue::fake();
    $user = pushActor();
    $subscription = pushSubscription('http-renewal');
    $this->postJson('/api/v1/auth/login', ['identifier' => $user->email, 'password' => 'password'])->assertOk();
    $this->withCredentials()->withCookie((string) config('session.cookie'), session()->getId());
    $body = ['account_id' => (string) $user->id, ...$subscription];
    $this->postJson('/api/v1/account/web-push', $body)->assertNoContent();
    $user->increment('access_revision');
    auth()->forgetGuards();
    $renew = [...$body, 'renew_access_revision' => $user->access_revision];
    $this->getJson('/api/v1/account/web-push')->assertOk()->assertJsonPath('subscribed', false)->assertJsonPath('renewable', true)->assertJsonPath('access_revision', $user->access_revision);
    $this->postJson('/api/v1/account/web-push', [...$renew, 'renew_access_revision' => (string) $user->access_revision])->assertUnprocessable();
    $this->postJson('/api/v1/account/web-push', $renew)->assertNoContent();
    $this->getJson('/api/v1/account/web-push')->assertOk()->assertJsonPath('subscribed', true)->assertJsonPath('renewable', false);
    $this->postJson('/api/v1/account/web-push', $renew)->assertNoContent();
    $this->deleteJson('/api/v1/account/web-push', ['account_id' => (string) $user->id])->assertNoContent();
    $this->postJson('/api/v1/account/web-push', $renew)->assertConflict();
    $this->assertDatabaseCount('push_subscriptions', 0);
    $this->assertDatabaseCount('account_notices', 0);
    Queue::assertNothingPushed();
});
