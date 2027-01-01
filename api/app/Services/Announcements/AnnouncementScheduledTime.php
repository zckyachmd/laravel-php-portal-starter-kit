<?php

namespace App\Services\Announcements;

use Carbon\CarbonImmutable;
use DateTimeZone;
use Illuminate\Validation\ValidationException;
use Throwable;

final class AnnouncementScheduledTime
{
    public const MAX_DELAY_HOURS = 24;

    public static function parse(string $value, string $timezone): CarbonImmutable
    {
        try {
            throw_unless(in_array($timezone, DateTimeZone::listIdentifiers(DateTimeZone::ALL), true), \InvalidArgumentException::class);
            throw_unless(preg_match('/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})\z/D', $value) === 1, \InvalidArgumentException::class);
            $normalized = str_ends_with($value, 'Z') ? substr($value, 0, -1).'+00:00' : $value;
            $instant = CarbonImmutable::createFromFormat('!Y-m-d\TH:i:sP', $normalized);
            throw_unless($instant instanceof CarbonImmutable && $instant->format('Y-m-d\TH:i:sP') === $normalized
                && $instant->setTimezone($timezone)->format('Y-m-d\TH:i:sP') === $normalized, \InvalidArgumentException::class);
            throw_unless($instant->isFuture() && $instant->lte(now()->addYear()), \InvalidArgumentException::class);

            return $instant->utc();
        } catch (Throwable) {
            throw ValidationException::withMessages(['scheduled_at' => 'Select a real future local time and its correct timezone offset, within one year.']);
        }
    }
}
