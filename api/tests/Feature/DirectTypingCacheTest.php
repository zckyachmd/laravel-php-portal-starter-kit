<?php

use App\Services\Chat\DirectTypingCache;

function typingCacheConfiguration(): void
{
    config([
        'session.driver' => 'database', 'realtime.enabled' => true,
        'realtime.presence_enabled' => true, 'realtime.presence_store' => 'array',
        'app.url' => 'http://localhost:5173', 'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.app_id' => 'fixture-app', 'broadcasting.connections.reverb.key' => 'fixture-key',
        'broadcasting.connections.reverb.secret' => 'fixture-secret', 'broadcasting.connections.reverb.options.host' => '127.0.0.1',
        'broadcasting.connections.reverb.options.port' => 8080, 'broadcasting.connections.reverb.options.scheme' => 'http',
        'realtime.public_host' => null, 'realtime.public_port' => null, 'realtime.public_scheme' => null, 'realtime.public_path' => '',
    ]);
}

it('bounds all account typing slots and stops only the exact tab, room and authority context', function (): void {
    typingCacheConfiguration();
    $cache = app(DirectTypingCache::class);
    $a = $cache->digest('scope-a-conversation-epoch');
    $b = $cache->digest('scope-b-conversation-epoch');
    expect($cache->change(1, $a, 'session-a', 'tab-a', true))->toBeTrue()
        ->and($cache->change(1, $a, 'session-a', 'tab-b', true))->toBeFalse()
        ->and($cache->change(1, $b, 'session-b', 'tab-a', true))->toBeTrue()
        ->and($cache->change(1, $a, 'session-a', 'tab-a', false))->toBeFalse()
        ->and($cache->sessions(1, $a))->toHaveCount(1)
        ->and($cache->sessions(1, $b))->toHaveCount(1)
        ->and($cache->sessions(2, $a))->toBe([])
        ->and($cache->change(1, $a, 'session-a', 'tab-b', false))->toBeTrue()
        ->and($cache->sessions(1, $a))->toBe([]);
    for ($i = 0; $i < 13; $i++) {
        $cache->change(3, $a, 'parallel-session-'.$i, 'tab', true);
    }
    expect($cache->sessions(3, $a))->toHaveCount(12)
        ->not->toHaveKey($cache->digest('session:parallel-session-0'));
    $this->travel(6)->seconds();
    expect($cache->sessions(1, $b))->toBe([])->and($cache->sessions(3, $a))->toBe([]);
    config(['realtime.enabled' => false]);
    expect($cache->change(1, $a, 'session-a', 'tab-a', true))->toBeFalse()->and($cache->sessions(1, $a))->toBe([]);
});
