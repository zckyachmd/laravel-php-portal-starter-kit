<?php

use App\Enums\Chat\ChatConversationKind;
use App\Enums\Installation\TeamsMode;
use App\Services\Chat\ChatPermissionCatalog;
use App\Support\Chat\ChatDirectPair;
use App\Support\Chat\ChatMessageText;
use App\Support\Chat\ChatParticipantWindow;
use App\Support\Chat\ChatScope;

test('chat scope is exact and cannot turn single workspace into a team channel', function () {
    $team = '019415ab-c000-7000-8000-000000000001';
    $other = '019415ab-c000-7000-8000-000000000002';
    $app = ChatScope::forMode(TeamsMode::SingleWorkspace, null);
    $scope = ChatScope::forMode(TeamsMode::TeamWorkspace, $team);
    expect($app->permitsKind(ChatConversationKind::Direct))->toBeTrue()
        ->and($app->permitsKind(ChatConversationKind::Channel))->toBeFalse()
        ->and($scope->permitsKind(ChatConversationKind::Channel))->toBeTrue()
        ->and($scope->equals(ChatScope::forMode(TeamsMode::TeamWorkspace, strtoupper($team))))->toBeTrue()
        ->and($scope->equals(ChatScope::forMode(TeamsMode::TeamWorkspace, $other)))->toBeFalse()
        ->and($scope->equals($app))->toBeFalse();
    expect(fn () => ChatScope::forMode(TeamsMode::SingleWorkspace, $team))->toThrow(InvalidArgumentException::class);
    expect(fn () => ChatScope::forMode(TeamsMode::TeamWorkspace, null))->toThrow(InvalidArgumentException::class);
});

test('direct pairs are canonical distinct identities scoped by installation mode', function () {
    $app = ChatScope::forMode(TeamsMode::SingleWorkspace, null);
    expect(ChatDirectPair::canonical($app, '01900000-0000-7000-8000-000000000002', '01900000-0000-7000-8000-000000000001'))->toBe(['01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000002']);
    expect(fn () => ChatDirectPair::canonical($app, '01900000-0000-7000-8000-000000000001', '01900000-0000-7000-8000-000000000001'))->toThrow(InvalidArgumentException::class);
    expect(fn () => ChatDirectPair::canonical($app, '02', '2'))->toThrow(InvalidArgumentException::class);
    $scope = ChatScope::forMode(TeamsMode::TeamWorkspace, '019415ab-c000-7000-8000-000000000001');
    $first = '019415ab-c000-7000-8000-000000000002';
    $second = '019415ab-c000-7000-8000-000000000003';
    expect(ChatDirectPair::canonical($scope, $second, strtoupper($first)))->toBe([$first, $second]);
    expect(fn () => ChatDirectPair::canonical($scope, '1', '2'))->toThrow(InvalidArgumentException::class);
});

test('read window cannot reveal pre-admission history or advance beyond a server watermark', function () {
    $window = new ChatParticipantWindow(2, 12, 12);
    expect($window->contains(12))->toBeFalse()
        ->and($window->contains(13))->toBeTrue()
        ->and($window->advanceRead(15, 16)->lastReadSequence)->toBe(15);
    expect(fn () => $window->advanceRead(11, 16))->toThrow(InvalidArgumentException::class);
    expect(fn () => $window->advanceRead(17, 16))->toThrow(InvalidArgumentException::class);
    expect(fn () => new ChatParticipantWindow(0, 12, 12))->toThrow(InvalidArgumentException::class);
    expect(fn () => new ChatParticipantWindow(1, 12, 11))->toThrow(InvalidArgumentException::class);
});

test('bounded chat text accepts Unicode and permitted plain markdown syntax without retaining submissions', function () {
    ChatMessageText::validate("Halo 👩‍💻\n**hello**\n`code`\n> Quote", 4000);
    ChatMessageText::validate(str_repeat('😀', 8000), 8000);
    expect(fn () => ChatMessageText::validate(' ', 4000))->toThrow(InvalidArgumentException::class, 'Invalid chat message.');
    expect(fn () => ChatMessageText::validate(str_repeat('😀', 8001), 8000))->toThrow(InvalidArgumentException::class, 'Invalid chat message.');
    expect(fn () => ChatMessageText::validate("message\0", 4000))->toThrow(InvalidArgumentException::class, 'Invalid chat message.');
    expect(fn () => ChatMessageText::validate('<b>raw html</b>', 4000))->toThrow(InvalidArgumentException::class, 'Invalid chat message.');
    expect(fn () => ChatMessageText::validate('![media](asset)', 4000))->toThrow(InvalidArgumentException::class, 'Invalid chat message.');
});

test('reserved chat permission catalog excludes cross mode and keeps oversight separate', function () {
    $app = ChatPermissionCatalog::global(TeamsMode::SingleWorkspace);
    $team = ChatPermissionCatalog::global(TeamsMode::TeamWorkspace);
    expect($app)->toHaveKeys(['chat.view', 'chat.send', 'chat.dm.create', 'chat.oversight.metadata', 'chat.oversight.content'])
        ->and($app)->not->toHaveKey('teams.chat.view')
        ->and($team)->toHaveKey('teams.chat.view')
        ->and($team)->not->toHaveKey('chat.dm.create')
        ->and(ChatPermissionCatalog::team(TeamsMode::SingleWorkspace))->toBe([])
        ->and(ChatPermissionCatalog::team(TeamsMode::TeamWorkspace))->not->toHaveKey('chat.oversight.content');
    expect($team['chat.oversight.content']['requires'])->toBe(['chat.oversight.metadata']);
});
