<?php

use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Crypto\ChatEncryptedValue;
use Illuminate\Encryption\Encrypter;
use Illuminate\Support\Str;

function chatTestKey(): string
{
    return base64_encode(Encrypter::generateKey('aes-256-gcm'));
}

function chatTestUuid(): string
{
    return (string) Str::uuid7();
}

it('round trips bounded text with a randomized native authenticated envelope and no plaintext metadata', function (): void {
    $ring = ChatKeyRing::fromSecretSource(chatTestUuid(), 'chat-v1', ['chat-v1' => chatTestKey()]);
    $context = ChatCipherContext::message(TeamsMode::SingleWorkspace, null, chatTestUuid(), chatTestUuid(), chatTestUuid(), 1, 1, 1);
    $text = str_repeat('🟢', 8000);
    $first = $ring->encrypt($context, $text);
    $second = $ring->encrypt($context, $text);

    expect($first->keyVersion)->toBe('chat-v1')
        ->and($first->ciphertext)->not->toBe($second->ciphertext)
        ->and($first->ciphertext)->not->toContain($text)
        ->and($ring->decrypt($context, $first))->toBe($text)
        ->and($ring->decrypt($context, $second))->toBe($text);
    expect(fn () => $ring->encrypt($context, $text.'x'))->toThrow(ChatCryptoUnavailable::class);
    expect(fn () => $ring->encrypt($context, "\xFF"))->toThrow(ChatCryptoUnavailable::class);
});

it('rejects moving ciphertext to another installation or any other trusted record context', function (): void {
    $namespace = chatTestUuid();
    $keys = ['chat-v1' => chatTestKey()];
    $ring = ChatKeyRing::fromSecretSource($namespace, 'chat-v1', $keys);
    $team = chatTestUuid();
    $conversation = chatTestUuid();
    $message = chatTestUuid();
    $author = chatTestUuid();
    $context = ChatCipherContext::message(TeamsMode::TeamWorkspace, $team, $conversation, $message, $author, 2, 10, 3);
    $encrypted = $ring->encrypt($context, 'Private synthetic message');
    $mismatches = [
        ChatCipherContext::message(TeamsMode::SingleWorkspace, null, $conversation, $message, $author, 2, 10, 3),
        ChatCipherContext::message(TeamsMode::TeamWorkspace, chatTestUuid(), $conversation, $message, $author, 2, 10, 3),
        ChatCipherContext::message(TeamsMode::TeamWorkspace, $team, chatTestUuid(), $message, $author, 2, 10, 3),
        ChatCipherContext::message(TeamsMode::TeamWorkspace, $team, $conversation, chatTestUuid(), $author, 2, 10, 3),
        ChatCipherContext::message(TeamsMode::TeamWorkspace, $team, $conversation, $message, chatTestUuid(), 2, 10, 3),
        ChatCipherContext::message(TeamsMode::TeamWorkspace, $team, $conversation, $message, $author, 3, 10, 3),
        ChatCipherContext::message(TeamsMode::TeamWorkspace, $team, $conversation, $message, $author, 2, 11, 3),
        ChatCipherContext::message(TeamsMode::TeamWorkspace, $team, $conversation, $message, $author, 2, 10, 4),
        ChatCipherContext::channelName($team, $conversation),
    ];
    foreach ($mismatches as $wrong) {
        expect(fn () => $ring->decrypt($wrong, $encrypted))->toThrow(ChatCryptoUnavailable::class);
    }
    $other = ChatKeyRing::fromSecretSource(chatTestUuid(), 'chat-v1', $keys);
    expect(fn () => $other->decrypt($context, $encrypted))->toThrow(ChatCryptoUnavailable::class);
});

it('writes only the active key and reads exact still-retained historical versions', function (): void {
    $namespace = chatTestUuid();
    $keys = ['chat-v1' => chatTestKey(), 'chat-v2' => chatTestKey()];
    $v1 = ChatKeyRing::fromSecretSource($namespace, 'chat-v1', $keys);
    $v2 = ChatKeyRing::fromSecretSource($namespace, 'chat-v2', $keys);
    $context = ChatCipherContext::channelName(chatTestUuid(), chatTestUuid());
    $old = $v1->encrypt($context, 'Synthetic channel');
    $new = $v2->encrypt($context, 'Synthetic channel');
    expect($old->keyVersion)->toBe('chat-v1')
        ->and($new->keyVersion)->toBe('chat-v2')
        ->and($v2->decrypt($context, $old))->toBe('Synthetic channel');
    expect(fn () => $v2->decrypt($context, new ChatEncryptedValue($old->ciphertext, 'chat-v2')))->toThrow(ChatCryptoUnavailable::class);
    $retired = ChatKeyRing::fromSecretSource($namespace, 'chat-v2', ['chat-v2' => $keys['chat-v2']]);
    expect(fn () => $retired->decrypt($context, $old))->toThrow(ChatCryptoUnavailable::class);
    expect($retired->decrypt($context, $new))->toBe('Synthetic channel');
});

it('fails closed on missing invalid or reused key identity and invalid authenticated content', function (): void {
    $namespace = chatTestUuid();
    $secret = chatTestKey();
    foreach ([[], ['bad key' => $secret], ['chat-v1' => 'a'], ['chat-v1' => $secret, 'chat-v2' => $secret]] as $invalid) {
        expect(fn () => ChatKeyRing::fromSecretSource($namespace, 'chat-v1', $invalid))->toThrow(ChatCryptoUnavailable::class);
    }
    $ring = ChatKeyRing::fromSecretSource($namespace, 'chat-v1', ['chat-v1' => $secret]);
    $context = ChatCipherContext::channelName(chatTestUuid(), chatTestUuid());
    $encrypted = $ring->encrypt($context, 'Synthetic channel');
    $payload = json_decode(base64_decode($encrypted->ciphertext, true), true, 8, JSON_THROW_ON_ERROR);
    $payload['tag'] = base64_encode(random_bytes(16));
    $tampered = new ChatEncryptedValue(base64_encode(json_encode($payload, JSON_THROW_ON_ERROR)), 'chat-v1');
    expect(fn () => $ring->decrypt($context, $tampered))->toThrow(ChatCryptoUnavailable::class);
    expect(fn () => $ring->decrypt($context, new ChatEncryptedValue(str_repeat('x', 100001), 'chat-v1')))->toThrow(ChatCryptoUnavailable::class);
    expect(fn () => serialize($ring))->toThrow(ChatCryptoUnavailable::class);
    expect($ring->__debugInfo())->toBe(['active_key_version' => 'chat-v1']);
});

it('rejects mismatched scope and invalid message counters before encryption', function (): void {
    expect(fn () => ChatCipherContext::message(TeamsMode::SingleWorkspace, chatTestUuid(), chatTestUuid(), chatTestUuid(), chatTestUuid(), 1, 1, 1))->toThrow(InvalidArgumentException::class);
    expect(fn () => ChatCipherContext::message(TeamsMode::TeamWorkspace, null, chatTestUuid(), chatTestUuid(), chatTestUuid(), 1, 1, 1))->toThrow(InvalidArgumentException::class);
    expect(fn () => ChatCipherContext::message(TeamsMode::SingleWorkspace, null, chatTestUuid(), chatTestUuid(), chatTestUuid(), 0, 1, 1))->toThrow(InvalidArgumentException::class);
});

it('binds protected operation fingerprints to purpose, action, operation ID and exact expected/result versions', function (): void {
    $ring = ChatKeyRing::fromSecretSource(chatTestUuid(), 'chat-v1', ['chat-v1' => chatTestKey()]);
    $conversation = chatTestUuid();
    $message = chatTestUuid();
    $author = chatTestUuid();
    $operation = chatTestUuid();
    $context = ChatCipherContext::messageOperation(TeamsMode::SingleWorkspace, null, $conversation, $message, $author, 1, $operation, 'edit', 1, 2);
    $fingerprint = hash('sha256', 'Synthetic operation');
    $encrypted = $ring->encrypt($context, $fingerprint);
    expect($ring->decrypt($context, $encrypted))->toBe($fingerprint);
    foreach ([
        ChatCipherContext::message(TeamsMode::SingleWorkspace, null, $conversation, $message, $author, 1, 1, 2),
        ChatCipherContext::messageOperation(TeamsMode::SingleWorkspace, null, $conversation, $message, $author, 1, $operation, 'delete', 1, 2),
        ChatCipherContext::messageOperation(TeamsMode::SingleWorkspace, null, $conversation, $message, $author, 1, chatTestUuid(), 'edit', 1, 2),
        ChatCipherContext::messageOperation(TeamsMode::SingleWorkspace, null, $conversation, $message, $author, 1, $operation, 'edit', 2, 3),
    ] as $wrong) {
        expect(fn () => $ring->decrypt($wrong, $encrypted))->toThrow(ChatCryptoUnavailable::class);
    }
});
