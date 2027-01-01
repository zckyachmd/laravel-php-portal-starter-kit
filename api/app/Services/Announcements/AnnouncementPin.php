<?php

namespace App\Services\Announcements;

use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Support\Carbon;
use InvalidArgumentException;

final class AnnouncementPin
{
    public static function input(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }
        if (! preg_match('/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)\z/D', $value)) {
            throw new InvalidArgumentException('Use a date and time with timezone.');
        }
        $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:sP', $value);
        if ($date === false || DateTimeImmutable::getLastErrors() !== false) {
            throw new InvalidArgumentException('Invalid pin end date.');
        }

        return $date->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }

    public static function output(?string $stored): ?string
    {
        return $stored === null ? null : Carbon::parse($stored, 'UTC')->utc()->toIso8601String();
    }

    public static function active(bool $pinned, ?string $until, Carbon $now): bool
    {
        return $pinned && ($until === null || Carbon::parse($until, 'UTC')->gt($now));
    }

    public static function assertNewTime(?string $until, Carbon $now, Carbon $expires): void
    {
        if ($until !== null) {
            $end = Carbon::parse($until, 'UTC');
            abort_unless($end->gt($now) && $end->lte($expires), 422, 'Pin end time must be in the future and no later than announcement expiry.');
        }
    }

    public static function boolean(mixed $value): bool
    {
        return match ($value) {
            true, 1, '1', 't' => true,
            false, 0, '0', 'f' => false,
            default => abort(503, 'Announcement is unavailable.'),
        };
    }
}
