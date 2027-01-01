<?php

use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Announcements\AnnouncementStatus;
use App\Enums\Installation\TeamsMode;
use App\Services\Announcements\AnnouncementLifecycle;
use App\Services\Announcements\AnnouncementPermissionCatalog;
use App\Support\Announcements\AnnouncementDraft;

const ANNOUNCEMENT_TEAM_A = '018f0000-0000-7000-8000-000000000001';
const ANNOUNCEMENT_TEAM_B = '018f0000-0000-7000-8000-000000000002';

function announcementDraft(AnnouncementScope $scope = AnnouncementScope::Global, array $teams = [], string $body = 'Read the **handoff** instructions.', int $expiry = 30, bool $pinned = false): AnnouncementDraft
{
    return new AnnouncementDraft('Maintenance notice', $body, $scope, $teams, $expiry, $pinned);
}

test('global scope works in either installation mode', function () {
    $draft = announcementDraft();
    $draft->assertAudience(TeamsMode::SingleWorkspace, []);
    $draft->assertAudience(TeamsMode::TeamWorkspace, [ANNOUNCEMENT_TEAM_A]);
    expect($draft->teamIds)->toBe([]);
});

test('team audience is canonical and restricted to active selected teams', function () {
    $draft = announcementDraft(AnnouncementScope::Teams, [ANNOUNCEMENT_TEAM_B, ANNOUNCEMENT_TEAM_A]);
    expect($draft->teamIds)->toBe([ANNOUNCEMENT_TEAM_A, ANNOUNCEMENT_TEAM_B]);
    $draft->assertAudience(TeamsMode::TeamWorkspace, [ANNOUNCEMENT_TEAM_A, ANNOUNCEMENT_TEAM_B]);

    expect(fn () => $draft->assertAudience(TeamsMode::SingleWorkspace, []))->toThrow(InvalidArgumentException::class);
    expect(fn () => $draft->assertAudience(TeamsMode::TeamWorkspace, [ANNOUNCEMENT_TEAM_A]))->toThrow(InvalidArgumentException::class);
    expect(fn () => $draft->assertAudience(TeamsMode::TeamWorkspace, [ANNOUNCEMENT_TEAM_A, ANNOUNCEMENT_TEAM_B], ANNOUNCEMENT_TEAM_A))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft()->assertAudience(TeamsMode::TeamWorkspace, [ANNOUNCEMENT_TEAM_A], ANNOUNCEMENT_TEAM_A))->toThrow(InvalidArgumentException::class);
    announcementDraft(AnnouncementScope::Teams, [ANNOUNCEMENT_TEAM_A])->assertAudience(TeamsMode::TeamWorkspace, [ANNOUNCEMENT_TEAM_A, ANNOUNCEMENT_TEAM_B], ANNOUNCEMENT_TEAM_A);
});

test('invalid or duplicate target lists and text are rejected', function () {
    expect(fn () => announcementDraft(AnnouncementScope::Teams))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(AnnouncementScope::Global, [ANNOUNCEMENT_TEAM_A]))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(AnnouncementScope::Teams, [ANNOUNCEMENT_TEAM_A, ANNOUNCEMENT_TEAM_A]))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(AnnouncementScope::Teams, ['invalid']))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(body: ''))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(body: str_repeat('a', 12_001)))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(expiry: 366))->toThrow(InvalidArgumentException::class);
});

test('supports bounded text markdown and rejects media or raw html content', function () {
    $draft = announcementDraft(body: '**Bold** *italic* ~~strike~~ [Documentation](https://example.test/help) and `code`.');
    expect($draft->bodyMarkdown)->toContain('Documentation');
    expect(fn () => announcementDraft(body: '<strong>Raw HTML</strong>'))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(body: '![External image](https://example.test/image.png)'))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(body: '[Plain HTTP](http://example.test/help)'))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(body: '[Relative link](/help)'))->toThrow(InvalidArgumentException::class);
    expect(fn () => announcementDraft(body: '[File](file:///tmp/example)'))->toThrow(InvalidArgumentException::class);
});

test('lifecycle guards reject stale revisions and audience changes after publication', function () {
    $before = announcementDraft(AnnouncementScope::Teams, [ANNOUNCEMENT_TEAM_A]);
    $sameScope = announcementDraft(AnnouncementScope::Teams, [ANNOUNCEMENT_TEAM_A], 'Updated text', pinned: true);
    $otherScope = announcementDraft(AnnouncementScope::Teams, [ANNOUNCEMENT_TEAM_B]);
    expect(AnnouncementLifecycle::nextRevision(1, 1))->toBe(2);
    expect(fn () => AnnouncementLifecycle::nextRevision(2, 1))->toThrow(InvalidArgumentException::class);
    AnnouncementLifecycle::assertEditable(AnnouncementStatus::Draft, $before, $otherScope);
    AnnouncementLifecycle::assertEditable(AnnouncementStatus::Published, $before, $sameScope);
    expect(fn () => AnnouncementLifecycle::assertEditable(AnnouncementStatus::Published, $before, $otherScope))->toThrow(InvalidArgumentException::class);
    expect(fn () => AnnouncementLifecycle::assertEditable(AnnouncementStatus::Published, $before, announcementDraft(AnnouncementScope::Teams, [ANNOUNCEMENT_TEAM_A], expiry: 45)))->toThrow(InvalidArgumentException::class);
    expect(fn () => AnnouncementLifecycle::assertEditable(AnnouncementStatus::Archived, $before, $sameScope))->toThrow(InvalidArgumentException::class);
    AnnouncementLifecycle::assertPublishable(AnnouncementStatus::Draft, 0);
    expect(fn () => AnnouncementLifecycle::assertPublishable(AnnouncementStatus::Published, 1))->toThrow(InvalidArgumentException::class);
    AnnouncementLifecycle::assertArchivable(AnnouncementStatus::Published, 1);
    expect(fn () => AnnouncementLifecycle::assertArchivable(AnnouncementStatus::Draft, 0))->toThrow(InvalidArgumentException::class);
});

test('visibility ends exactly at expiry and never exposes drafts or archives', function () {
    $published = new DateTimeImmutable('2026-12-30T00:00:00Z');
    $expires = AnnouncementLifecycle::expiresAt($published, 30);
    expect($expires->format(DATE_ATOM))->toBe('2027-01-29T00:00:00+00:00');
    expect(AnnouncementLifecycle::visible(AnnouncementStatus::Published, $published, $expires, $published))->toBeTrue();
    expect(AnnouncementLifecycle::visible(AnnouncementStatus::Published, $published, $expires, $expires))->toBeFalse();
    expect(AnnouncementLifecycle::visible(AnnouncementStatus::Draft, $published, $expires, $published))->toBeFalse();
    expect(AnnouncementLifecycle::visible(AnnouncementStatus::Archived, $published, $expires, $published))->toBeFalse();
    expect(AnnouncementLifecycle::visible(AnnouncementStatus::Published, null, $expires, $published))->toBeFalse();
});

test('permission keys are reserved and do not imply settings activation from manage', function () {
    expect(AnnouncementPermissionCatalog::SETTINGS['settings.announcements.manage'])->not->toContain('settings.announcements.activate');
    expect(AnnouncementPermissionCatalog::SETTINGS['settings.announcements.activate'])->toBe(['settings.announcements.view']);
    expect(AnnouncementPermissionCatalog::APPLICATION['announcements.publish'])->toBe(['announcements.manage']);
    expect(AnnouncementPermissionCatalog::TEAM['team.announcements.publish'])->toBe(['team.announcements.manage']);
});
