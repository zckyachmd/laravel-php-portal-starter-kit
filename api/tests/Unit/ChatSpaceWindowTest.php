<?php

use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Services\Chat\Crypto\ChatKeyRing;
use App\Services\Chat\Spaces\ChatSpacePermissionCatalog;
use App\Support\Chat\Admission\ChatAdmissionSnapshot;
use App\Support\Chat\Crypto\ChatCipherContext;
use App\Support\Chat\Spaces\ChatSpaceWindow;
use Illuminate\Support\Str;

it('admits only future sequence and never restores a prior window on rejoin', function () {
    $snapshot = new ChatAdmissionSnapshot(1, 1, 1, 0);
    $first = ChatSpaceWindow::first(14);
    expect($first->contains(14))->toBeFalse()->and($first->contains(15))->toBeTrue();
    expect(fn () => ChatSpaceWindow::rejoin($first, $snapshot, $snapshot, 24, false))->toThrow(ChatAdmissionDenied::class);
    $next = ChatSpaceWindow::rejoin($first, $snapshot, $snapshot, 24, true);
    expect($next->epoch)->toBe(2)->and($next->contains(24))->toBeFalse()->and($next->contains(25))->toBeTrue();
    expect(fn () => ChatSpaceWindow::current($next, $snapshot, $snapshot, false, 1, 25))->toThrow(ChatAdmissionDenied::class);
    expect(fn () => ChatSpaceWindow::current($next, $snapshot, new ChatAdmissionSnapshot(2, 1, 1, 0), false, 2, 25))->toThrow(ChatAdmissionDenied::class);
});

it('reserves distinct space-kind permissions and global delegation but never aliases direct access', function () {
    expect(ChatSpacePermissionCatalog::required(TeamsMode::SingleWorkspace, ChatSpaceKind::PrivateGroup, ChatSpaceCapability::Create))->toBe(['chat.view', 'chat.send', 'chat.groups.view', 'chat.groups.send', 'chat.groups.create']);
    expect(ChatSpacePermissionCatalog::required(TeamsMode::TeamWorkspace, ChatSpaceKind::Channel, ChatSpaceCapability::Manage))->toBe(['team.chat.view', 'team.chat.channels.view', 'team.chat.channels.manage']);
    expect(ChatSpacePermissionCatalog::delegation(ChatSpaceKind::PrivateGroup, ChatSpaceCapability::Manage))->toBe('teams.chat.groups.manage');
});

it('authenticates encrypted space names against scope and kind', function () {
    $ring = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'v1', ['v1' => base64_encode(random_bytes(32))]);
    $id = (string) Str::uuid7();
    $context = ChatCipherContext::spaceName(TeamsMode::SingleWorkspace, null, $id, ChatSpaceKind::Channel);
    $encrypted = $ring->encrypt($context, 'Synthetic space');
    expect($ring->decrypt($context, $encrypted))->toBe('Synthetic space');
    expect(fn () => $ring->decrypt(ChatCipherContext::spaceName(TeamsMode::SingleWorkspace, null, $id, ChatSpaceKind::PrivateGroup), $encrypted))->toThrow(ChatCryptoUnavailable::class);
    expect(fn () => $ring->decrypt(ChatCipherContext::spaceName(TeamsMode::TeamWorkspace, (string) Str::uuid7(), $id, ChatSpaceKind::Channel), $encrypted))->toThrow(ChatCryptoUnavailable::class);
});

it('keeps old scoped channel indexes resolvable after active-key rotation and separates scope', function () {
    $namespace = (string) Str::uuid7();
    $old = base64_encode(random_bytes(32));
    $new = base64_encode(random_bytes(32));
    $team = (string) Str::uuid7();
    $prior = ChatKeyRing::fromSecretSource($namespace, 'v1', ['v1' => $old]);
    $rotated = ChatKeyRing::fromSecretSource($namespace, 'v2', ['v1' => $old, 'v2' => $new]);
    $before = $prior->spaceNameIndexes(TeamsMode::TeamWorkspace, $team, 'general');
    $after = $rotated->spaceNameIndexes(TeamsMode::TeamWorkspace, $team, 'general');
    expect($after['v1'])->toBe($before['v1'])->and($after['v2'])->not->toBe($after['v1']);
    expect($rotated->spaceNameIndexes(TeamsMode::TeamWorkspace, (string) Str::uuid7(), 'general')['v1'])->not->toBe($before['v1']);
});

it('keeps encrypted space message and operation domains distinct from direct and other space kinds', function () {
    $ring = ChatKeyRing::fromSecretSource((string) Str::uuid7(), 'v1', ['v1' => base64_encode(random_bytes(32))]);
    $space = (string) Str::uuid7();
    $message = (string) Str::uuid7();
    $author = (string) Str::uuid7();
    $mode = TeamsMode::SingleWorkspace;
    $context = ChatCipherContext::spaceMessage($mode, null, ChatSpaceKind::Channel, $space, $message, $author, 1, 1, 1);
    $body = $ring->encrypt($context, 'Synthetic message');
    expect($ring->decrypt($context, $body))->toBe('Synthetic message');
    expect(fn () => $ring->decrypt(ChatCipherContext::message($mode, null, $space, $message, $author, 1, 1, 1), $body))->toThrow(ChatCryptoUnavailable::class);
    expect(fn () => $ring->decrypt(ChatCipherContext::spaceMessage($mode, null, ChatSpaceKind::PrivateGroup, $space, $message, $author, 1, 1, 1), $body))->toThrow(ChatCryptoUnavailable::class);
    expect(fn () => $ring->decrypt(ChatCipherContext::spaceMessage($mode, null, ChatSpaceKind::Channel, $space, $message, $author, 2, 1, 1), $body))->toThrow(ChatCryptoUnavailable::class);
    $operationId = (string) Str::uuid7();
    $receiptContext = ChatCipherContext::spaceMessageOperation($mode, null, ChatSpaceKind::Channel, $space, $message, $author, 1, $operationId, 'create', 0, 1);
    $receipt = $ring->encrypt($receiptContext, str_repeat('f', 64));
    expect($ring->decrypt($receiptContext, $receipt))->toBe(str_repeat('f', 64));
    expect(fn () => $ring->decrypt($context, $receipt))->toThrow(ChatCryptoUnavailable::class);
});
