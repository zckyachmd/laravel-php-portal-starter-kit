<?php

namespace App\Services\Notifications;

use App\Models\User;
use App\Services\Announcements\AnnouncementNotificationPreferences;
use App\Services\Chat\ChatNotificationPreferences;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class NoticePreferenceSnapshot
{
    public const MAX_VERSION = 9007199254740990;

    private function __construct(private ?stdClass $row) {}

    public static function read(User $user): self
    {
        return new self(DB::table('user_preferences')->useWritePdo()->where('user_id', $user->getKey())
            ->whereNotNull('notice_version')->first(['notice_version', 'news_push_enabled', 'chat_push_enabled', 'news_email_enabled', 'news_email_version']));
    }

    public function version(): int
    {
        return $this->validatedVersion($this->row->notice_version ?? 1);
    }

    public function announcementPush(): bool
    {
        return $this->row === null ? AnnouncementNotificationPreferences::DEFAULT_ENABLED : $this->enabled($this->row->news_push_enabled);
    }

    public function chatPush(): bool
    {
        return $this->row === null ? ChatNotificationPreferences::DEFAULT_ENABLED : $this->enabled($this->row->chat_push_enabled);
    }

    /** @return array{enabled:bool,consent_version:int} */
    public function announcementEmail(): array
    {
        if ($this->row === null) {
            return ['enabled' => false, 'consent_version' => 1];
        }

        return ['enabled' => $this->enabled($this->row->news_email_enabled), 'consent_version' => $this->validatedVersion($this->row->news_email_version)];
    }

    private function validatedVersion(mixed $value): int
    {
        $version = (int) $value;
        abort_unless($version >= 1 && $version <= self::MAX_VERSION, 503, 'Notification preferences are unavailable.');

        return $version;
    }

    private function enabled(mixed $value): bool
    {
        return match ($value) {
            true, 1, '1', 't' => true,
            false, 0, '0', 'f' => false,
            default => abort(503),
        };
    }
}
