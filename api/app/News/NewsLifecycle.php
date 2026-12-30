<?php

namespace App\News;

use DateTimeImmutable;
use InvalidArgumentException;

/** Pure lifecycle guards. No publication, storage, delivery or authorization side effects. */
final class NewsLifecycle
{
    public const MAX_REVISION = 9007199254740990;

    public static function nextRevision(int $current, int $expected): int
    {
        if ($current < 1 || $current >= self::MAX_REVISION || $expected !== $current) {
            throw new InvalidArgumentException('Announcement changed. Reload before continuing.');
        }

        return $current + 1;
    }

    public static function assertEditable(NewsStatus $status, NewsDraft $before, NewsDraft $after): void
    {
        if ($status === NewsStatus::Archived
            || ($status === NewsStatus::Published && (! $before->sameAudience($after) || $before->expiryDays !== $after->expiryDays))) {
            throw new InvalidArgumentException('Announcement audience or lifecycle is locked.');
        }
    }

    public static function assertPublishable(NewsStatus $status, int $publishGeneration): void
    {
        if ($status !== NewsStatus::Draft || $publishGeneration !== 0) {
            throw new InvalidArgumentException('Announcement has already been published or archived.');
        }
    }

    public static function assertArchivable(NewsStatus $status, int $publishGeneration): void
    {
        if ($status !== NewsStatus::Published || $publishGeneration !== 1) {
            throw new InvalidArgumentException('Only a published announcement can be archived.');
        }
    }

    public static function expiresAt(DateTimeImmutable $publishedAt, int $expiryDays): DateTimeImmutable
    {
        if ($expiryDays < NewsDraft::MIN_EXPIRY_DAYS || $expiryDays > NewsDraft::MAX_EXPIRY_DAYS) {
            throw new InvalidArgumentException('Invalid announcement expiry.');
        }

        return $publishedAt->setTimezone(new \DateTimeZone('UTC'))->modify('+'.$expiryDays.' days');
    }

    public static function visible(NewsStatus $status, ?DateTimeImmutable $publishedAt, ?DateTimeImmutable $expiresAt, DateTimeImmutable $now): bool
    {
        return $status === NewsStatus::Published && $publishedAt !== null && $expiresAt !== null
            && $publishedAt <= $now && $now < $expiresAt;
    }
}
