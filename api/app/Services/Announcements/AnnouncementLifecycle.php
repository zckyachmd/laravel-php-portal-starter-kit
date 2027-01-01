<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementStatus;
use App\Support\Announcements\AnnouncementDraft;
use DateTimeImmutable;
use InvalidArgumentException;

/** Pure lifecycle guards. No publication, storage, delivery or authorization side effects. */
final class AnnouncementLifecycle
{
    public const MAX_REVISION = 9007199254740990;

    public static function nextRevision(int $current, int $expected): int
    {
        if ($current < 1 || $current >= self::MAX_REVISION || $expected !== $current) {
            throw new InvalidArgumentException('Announcement changed. Reload before continuing.');
        }

        return $current + 1;
    }

    public static function assertEditable(AnnouncementStatus $status, AnnouncementDraft $before, AnnouncementDraft $after): void
    {
        if ($status === AnnouncementStatus::Archived
            || ($status === AnnouncementStatus::Published && (! $before->sameAudience($after) || $before->expiryDays !== $after->expiryDays))) {
            throw new InvalidArgumentException('Announcement audience or lifecycle is locked.');
        }
    }

    public static function assertPublishable(AnnouncementStatus $status, int $publishGeneration): void
    {
        if ($status !== AnnouncementStatus::Draft || $publishGeneration !== 0) {
            throw new InvalidArgumentException('Announcement has already been published or archived.');
        }
    }

    public static function assertArchivable(AnnouncementStatus $status, int $publishGeneration): void
    {
        if ($status !== AnnouncementStatus::Published || $publishGeneration !== 1) {
            throw new InvalidArgumentException('Only a published announcement can be archived.');
        }
    }

    public static function expiresAt(DateTimeImmutable $publishedAt, int $expiryDays): DateTimeImmutable
    {
        if ($expiryDays < AnnouncementDraft::MIN_EXPIRY_DAYS || $expiryDays > AnnouncementDraft::MAX_EXPIRY_DAYS) {
            throw new InvalidArgumentException('Invalid announcement expiry.');
        }

        return $publishedAt->setTimezone(new \DateTimeZone('UTC'))->modify('+'.$expiryDays.' days');
    }

    public static function visible(AnnouncementStatus $status, ?DateTimeImmutable $publishedAt, ?DateTimeImmutable $expiresAt, DateTimeImmutable $now): bool
    {
        return $status === AnnouncementStatus::Published && $publishedAt !== null && $expiresAt !== null
            && $publishedAt <= $now && $now < $expiresAt;
    }
}
