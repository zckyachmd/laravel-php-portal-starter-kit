<?php

use App\Installation\TeamsMode;
use App\News\NewsDraft;
use App\News\NewsLifecycle;
use App\News\NewsPermissionCatalog;
use App\News\NewsScope;
use App\News\NewsStatus;

const NEWS_TEAM_A = '018f0000-0000-7000-8000-000000000001';
const NEWS_TEAM_B = '018f0000-0000-7000-8000-000000000002';

function newsDraft(NewsScope $scope = NewsScope::Global, array $teams = [], string $body = 'Read the **handoff** instructions.', int $expiry = 30, bool $pinned = false): NewsDraft
{
    return new NewsDraft('Maintenance notice', $body, $scope, $teams, $expiry, $pinned);
}

test('global scope works in either installation mode', function () {
    $draft = newsDraft();
    $draft->assertAudience(TeamsMode::SingleWorkspace, []);
    $draft->assertAudience(TeamsMode::TeamWorkspace, [NEWS_TEAM_A]);
    expect($draft->teamIds)->toBe([]);
});

test('team audience is canonical and restricted to active selected teams', function () {
    $draft = newsDraft(NewsScope::Teams, [NEWS_TEAM_B, NEWS_TEAM_A]);
    expect($draft->teamIds)->toBe([NEWS_TEAM_A, NEWS_TEAM_B]);
    $draft->assertAudience(TeamsMode::TeamWorkspace, [NEWS_TEAM_A, NEWS_TEAM_B]);

    expect(fn () => $draft->assertAudience(TeamsMode::SingleWorkspace, []))->toThrow(InvalidArgumentException::class);
    expect(fn () => $draft->assertAudience(TeamsMode::TeamWorkspace, [NEWS_TEAM_A]))->toThrow(InvalidArgumentException::class);
    expect(fn () => $draft->assertAudience(TeamsMode::TeamWorkspace, [NEWS_TEAM_A, NEWS_TEAM_B], NEWS_TEAM_A))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft()->assertAudience(TeamsMode::TeamWorkspace, [NEWS_TEAM_A], NEWS_TEAM_A))->toThrow(InvalidArgumentException::class);
    newsDraft(NewsScope::Teams, [NEWS_TEAM_A])->assertAudience(TeamsMode::TeamWorkspace, [NEWS_TEAM_A, NEWS_TEAM_B], NEWS_TEAM_A);
});

test('invalid or duplicate target lists and text are rejected', function () {
    expect(fn () => newsDraft(NewsScope::Teams))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(NewsScope::Global, [NEWS_TEAM_A]))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(NewsScope::Teams, [NEWS_TEAM_A, NEWS_TEAM_A]))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(NewsScope::Teams, ['invalid']))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(body: ''))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(body: str_repeat('a', 12_001)))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(expiry: 366))->toThrow(InvalidArgumentException::class);
});

test('supports bounded text markdown and rejects media or raw html content', function () {
    $draft = newsDraft(body: '**Bold** *italic* ~~strike~~ [Documentation](https://example.test/help) and `code`.');
    expect($draft->bodyMarkdown)->toContain('Documentation');
    expect(fn () => newsDraft(body: '<strong>Raw HTML</strong>'))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(body: '![External image](https://example.test/image.png)'))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(body: '[Plain HTTP](http://example.test/help)'))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(body: '[Relative link](/help)'))->toThrow(InvalidArgumentException::class);
    expect(fn () => newsDraft(body: '[File](file:///tmp/example)'))->toThrow(InvalidArgumentException::class);
});

test('lifecycle guards reject stale revisions and audience changes after publication', function () {
    $before = newsDraft(NewsScope::Teams, [NEWS_TEAM_A]);
    $sameScope = newsDraft(NewsScope::Teams, [NEWS_TEAM_A], 'Updated text', pinned: true);
    $otherScope = newsDraft(NewsScope::Teams, [NEWS_TEAM_B]);
    expect(NewsLifecycle::nextRevision(1, 1))->toBe(2);
    expect(fn () => NewsLifecycle::nextRevision(2, 1))->toThrow(InvalidArgumentException::class);
    NewsLifecycle::assertEditable(NewsStatus::Draft, $before, $otherScope);
    NewsLifecycle::assertEditable(NewsStatus::Published, $before, $sameScope);
    expect(fn () => NewsLifecycle::assertEditable(NewsStatus::Published, $before, $otherScope))->toThrow(InvalidArgumentException::class);
    expect(fn () => NewsLifecycle::assertEditable(NewsStatus::Published, $before, newsDraft(NewsScope::Teams, [NEWS_TEAM_A], expiry: 45)))->toThrow(InvalidArgumentException::class);
    expect(fn () => NewsLifecycle::assertEditable(NewsStatus::Archived, $before, $sameScope))->toThrow(InvalidArgumentException::class);
    NewsLifecycle::assertPublishable(NewsStatus::Draft, 0);
    expect(fn () => NewsLifecycle::assertPublishable(NewsStatus::Published, 1))->toThrow(InvalidArgumentException::class);
    NewsLifecycle::assertArchivable(NewsStatus::Published, 1);
    expect(fn () => NewsLifecycle::assertArchivable(NewsStatus::Draft, 0))->toThrow(InvalidArgumentException::class);
});

test('visibility ends exactly at expiry and never exposes drafts or archives', function () {
    $published = new DateTimeImmutable('2026-12-30T00:00:00Z');
    $expires = NewsLifecycle::expiresAt($published, 30);
    expect($expires->format(DATE_ATOM))->toBe('2027-01-29T00:00:00+00:00');
    expect(NewsLifecycle::visible(NewsStatus::Published, $published, $expires, $published))->toBeTrue();
    expect(NewsLifecycle::visible(NewsStatus::Published, $published, $expires, $expires))->toBeFalse();
    expect(NewsLifecycle::visible(NewsStatus::Draft, $published, $expires, $published))->toBeFalse();
    expect(NewsLifecycle::visible(NewsStatus::Archived, $published, $expires, $published))->toBeFalse();
    expect(NewsLifecycle::visible(NewsStatus::Published, null, $expires, $published))->toBeFalse();
});

test('permission keys are reserved and do not imply settings activation from manage', function () {
    expect(NewsPermissionCatalog::SETTINGS['settings.announcements.manage'])->not->toContain('settings.announcements.activate');
    expect(NewsPermissionCatalog::SETTINGS['settings.announcements.activate'])->toBe(['settings.announcements.view']);
    expect(NewsPermissionCatalog::APPLICATION['announcements.publish'])->toBe(['announcements.manage']);
    expect(NewsPermissionCatalog::TEAM['team.announcements.publish'])->toBe(['team.announcements.manage']);
});
