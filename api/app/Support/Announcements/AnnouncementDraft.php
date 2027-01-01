<?php

namespace App\Support\Announcements;

use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Installation\TeamsMode;
use App\Services\Announcements\AnnouncementMarkdown;
use App\Services\Announcements\AnnouncementPin;
use InvalidArgumentException;

final readonly class AnnouncementDraft
{
    public const MAX_TITLE_CHARACTERS = 120;

    public const MAX_BODY_CHARACTERS = 12_000;

    public const MAX_BODY_BYTES = 48_000;

    public const MAX_TEAMS = 50;

    public const MIN_EXPIRY_DAYS = 1;

    public const MAX_EXPIRY_DAYS = 365;

    public const MAX_PIN_PER_SCOPE = 1;

    public const MAX_DASHBOARD_ITEMS = 3;

    public string $title;

    public string $bodyMarkdown;

    /** @var list<string> */
    public array $teamIds;

    public ?string $pinnedUntil;

    /**
     * Validate a draft value, not actor authorization. The writer must separately read the
     * installation mode, active target teams and current actor capabilities under its locks.
     *
     * @param  array<array-key,mixed>  $teamIds
     */
    public function __construct(
        string $title,
        string $bodyMarkdown,
        public AnnouncementScope $scope,
        array $teamIds,
        public int $expiryDays,
        public bool $pinned,
        ?string $pinnedUntil = null,
        public bool $pinUntilSpecified = false,
        public ?bool $notifyRecipients = null,
        public ?bool $notifyEmail = null,
    ) {
        if (strlen($title) > self::MAX_TITLE_CHARACTERS * 4 || strlen($bodyMarkdown) > self::MAX_BODY_BYTES
            || ! mb_check_encoding($title, 'UTF-8') || ! mb_check_encoding($bodyMarkdown, 'UTF-8')
            || mb_strlen($title, 'UTF-8') > self::MAX_TITLE_CHARACTERS
            || mb_strlen($bodyMarkdown, 'UTF-8') > self::MAX_BODY_CHARACTERS
            || preg_match('/[\p{Cc}\p{Zl}\p{Zp}]/u', $title) !== 0
            || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', $bodyMarkdown) !== 0) {
            throw new InvalidArgumentException('Invalid announcement text.');
        }
        $title = trim($title);
        $bodyMarkdown = trim(str_replace(["\r\n", "\r"], "\n", $bodyMarkdown));
        if ($title === '' || mb_strlen($title, 'UTF-8') > self::MAX_TITLE_CHARACTERS
            || $bodyMarkdown === '' || mb_strlen($bodyMarkdown, 'UTF-8') > self::MAX_BODY_CHARACTERS
            || strlen($bodyMarkdown) > self::MAX_BODY_BYTES) {
            throw new InvalidArgumentException('Invalid announcement text.');
        }
        AnnouncementMarkdown::validate($bodyMarkdown);
        if ($expiryDays < self::MIN_EXPIRY_DAYS || $expiryDays > self::MAX_EXPIRY_DAYS) {
            throw new InvalidArgumentException('Invalid announcement expiry.');
        }
        if (! array_is_list($teamIds) || count($teamIds) > self::MAX_TEAMS) {
            throw new InvalidArgumentException('Invalid announcement audience.');
        }
        $normalized = [];
        foreach ($teamIds as $teamId) {
            if (! is_string($teamId) || preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iD', $teamId) !== 1) {
                throw new InvalidArgumentException('Invalid announcement audience.');
            }
            $normalized[] = strtolower($teamId);
        }
        if (count(array_unique($normalized, SORT_STRING)) !== count($normalized)
            || ($scope === AnnouncementScope::Global) !== ($normalized === [])) {
            throw new InvalidArgumentException('Invalid announcement audience.');
        }
        sort($normalized, SORT_STRING);
        if (! $pinned && $pinnedUntil !== null) {
            throw new InvalidArgumentException('An unpinned announcement cannot have a pin end date.');
        }
        $this->pinnedUntil = AnnouncementPin::input($pinnedUntil);
        $this->title = $title;
        $this->bodyMarkdown = $bodyMarkdown;
        $this->teamIds = $normalized;
    }

    /**
     * Only trusted server-side active team IDs may be passed to this validator.
     * The optional team context is derived by the authorized team workspace service,
     * never from an unrestricted actor-supplied field.
     *
     * @param  list<string>  $activeTeamIds
     */
    public function assertAudience(TeamsMode $mode, array $activeTeamIds, ?string $ownTeamId = null): void
    {
        if ($mode === TeamsMode::SingleWorkspace && ($this->scope !== AnnouncementScope::Global || $ownTeamId !== null)) {
            throw new InvalidArgumentException('Team announcements are unavailable.');
        }
        if ($ownTeamId !== null && ($this->scope !== AnnouncementScope::Teams || $this->teamIds !== [strtolower($ownTeamId)])) {
            throw new InvalidArgumentException('Announcement audience must match the current team.');
        }
        if (array_diff($this->teamIds, array_map('strtolower', $activeTeamIds)) !== []) {
            throw new InvalidArgumentException('Announcement audience is unavailable.');
        }
    }

    public function sameAudience(self $other): bool
    {
        return $this->scope === $other->scope && $this->teamIds === $other->teamIds;
    }
}
