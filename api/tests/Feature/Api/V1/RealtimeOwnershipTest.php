<?php

use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Enums\Realtime\InvalidationTopic;
use App\Jobs\SendChatInvalidation;
use App\Jobs\SendChatSpaceInvalidation;
use App\Jobs\SendRealtimeInvalidation;
use App\Services\Realtime\Reverb\OriginRestrictedServer;
use App\Services\Realtime\Reverb\PrivateChannelEventHandler;
use Illuminate\Contracts\Encryption\Encrypter;
use Illuminate\Queue\SyncQueue;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Laravel\Reverb\Protocols\Pusher\EventHandler;
use Laravel\Reverb\Protocols\Pusher\Server;
use Laravel\Reverb\Servers\Reverb\Factory;

it('serializes encrypted realtime policy and chat jobs without enum class identity', function (): void {
    $account = '01957d3c-d955-7a2d-9a2e-9d782e123456';
    $queue = new class extends SyncQueue
    {
        public function encryptedPayload(object $job): string
        {
            return $this->createPayload($job, 'realtime');
        }
    };
    $queue->setContainer(app());

    foreach (InvalidationTopic::cases() as $topic) {
        $job = new SendRealtimeInvalidation($account, $topic, 2);
        $payload = json_decode($queue->encryptedPayload($job), true, flags: JSON_THROW_ON_ERROR);
        $encrypted = $payload['data']['command'];
        $serialized = app(Encrypter::class)->decrypt($encrypted);
        $restored = unserialize($serialized);
        expect($payload['data']['commandName'])->toBe(SendRealtimeInvalidation::class)
            ->and($encrypted)->not->toContain($account)
            ->and($serialized)->not->toContain('InvalidationTopic')
            ->and($restored)->toBeInstanceOf(SendRealtimeInvalidation::class)
            ->and($restored->accountId)->toBe($account)
            ->and($restored->topic)->toBe($topic->value)
            ->and($restored->version)->toBe(2)
            ->and($restored->queue)->toBe('realtime')
            ->and($restored->connection)->toBe('database');
    }

    foreach (TeamsMode::cases() as $mode) {
        $team = $mode === TeamsMode::TeamWorkspace ? '01957d3c-d955-7a2d-9a2e-9d782e123457' : null;
        $job = new SendChatInvalidation($mode, $team, $account, 'conversation', 'message', 1, 2, 3, 'active', 1700000000);
        $payload = json_decode($queue->encryptedPayload($job), true, flags: JSON_THROW_ON_ERROR);
        $encrypted = $payload['data']['command'];
        $serialized = app(Encrypter::class)->decrypt($encrypted);
        $restored = unserialize($serialized);
        expect($payload['data']['commandName'])->toBe(SendChatInvalidation::class)
            ->and($encrypted)->not->toContain($account)
            ->and($serialized)->not->toContain('TeamsMode')
            ->and($restored)->toBeInstanceOf(SendChatInvalidation::class)
            ->and($restored->mode)->toBe($mode->value)
            ->and($restored->team)->toBe($team)
            ->and($restored->author)->toBe($account)
            ->and($restored->authorEpoch)->toBe(1)
            ->and($restored->peerEpoch)->toBe(2)
            ->and($restored->version)->toBe(3)
            ->and($restored->queue)->toBe('realtime')
            ->and($restored->connection)->toBe('database');
    }

    foreach (ChatSpaceKind::cases() as $kind) {
        $job = new SendChatSpaceInvalidation('team', $kind, $account, 'space', 'message', 1, 2, 'active', 1700000000, [['id' => $account, 'epoch' => 3]]);
        $payload = json_decode($queue->encryptedPayload($job), true, flags: JSON_THROW_ON_ERROR);
        $encrypted = $payload['data']['command'];
        $serialized = app(Encrypter::class)->decrypt($encrypted);
        $restored = unserialize($serialized);
        expect($payload['data']['commandName'])->toBe(SendChatSpaceInvalidation::class)
            ->and($encrypted)->not->toContain($account)
            ->and($serialized)->not->toContain('ChatSpaceKind')
            ->and($restored)->toBeInstanceOf(SendChatSpaceInvalidation::class)
            ->and($restored->kind)->toBe($kind->value)
            ->and($restored->author)->toBe($account)
            ->and($restored->recipients)->toBe([['id' => $account, 'epoch' => 3]])
            ->and($restored->queue)->toBe('realtime')
            ->and($restored->connection)->toBe('database');
    }
});

it('rejects unknown queued policy topics and workspace modes before authority or transport access', function (): void {
    config([
        'session.driver' => 'database',
        'realtime.enabled' => true,
        'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app',
        'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret',
    ]);
    $account = '01957d3c-d955-7a2d-9a2e-9d782e123456';
    $policy = new SendRealtimeInvalidation($account, InvalidationTopic::AccessPolicy, 2);
    $policy->topic = 'unknown-topic';
    $chat = new SendChatInvalidation(TeamsMode::SingleWorkspace, null, $account, 'conversation', 'message', 1, 2, 3, 'active', now()->timestamp);
    $chat->mode = 'unknown-mode';
    $space = new SendChatSpaceInvalidation('team', ChatSpaceKind::Channel, $account, 'space', 'message', 1, 2, 'active', now()->timestamp, [['id' => $account, 'epoch' => 3]]);
    $space->kind = 'unknown-kind';

    // All paths must suppress before persistence, authority checks or broadcast.
    DB::shouldReceive('connection')->never();
    DB::shouldReceive('transaction')->never();
    Broadcast::shouldReceive('connection')->never();
    app()->call([$policy, 'handle']);
    app()->call([$chat, 'handle']);
    app()->call([$space, 'handle']);
});

it('resolves the existing restricted Reverb protocol adapters', function (): void {
    // Native Reverb registers channel manager bindings when creating its router, without opening a socket.
    Factory::makePusherRouter('');

    expect(app(Server::class))->toBeInstanceOf(OriginRestrictedServer::class)
        ->and(app(EventHandler::class))->toBeInstanceOf(PrivateChannelEventHandler::class);
});
