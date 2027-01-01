<?php

namespace App\Services\Announcements;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Notifications\NoticePreferenceSnapshot;
use App\Services\Notifications\NotificationPreferences;
use App\Services\Notifications\Push\PushConfiguration;
use App\Services\Settings\RuntimeSettings;
use App\Settings\AnnouncementSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

final class AnnouncementNotificationPreferences
{
    public const DEFAULT_ENABLED = true;

    public function __construct(
        private readonly AnnouncementNoticeAccess $access,
        private readonly RuntimeSettings $settings,
        private readonly PushConfiguration $push,
    ) {}

    public function available(User $user): bool
    {
        return $this->access->categoryAvailable($user);
    }

    /** @return array{version:int,enabled:bool} */
    public function snapshot(User $user): array
    {
        $snapshot = NoticePreferenceSnapshot::read($user);

        return ['version' => $snapshot->version(), 'enabled' => $snapshot->announcementPush()];
    }

    public function pushAvailable(User $user): bool
    {
        try {
            return $this->available($user) && $this->settings->read(AnnouncementSettings::class)->push_enabled && $this->push->credentials() !== null;
        } catch (Throwable) {
            return false;
        }
    }

    public function pushVersion(User $user): ?int
    {
        if (! $this->pushAvailable($user)) {
            return null;
        }
        $snapshot = $this->snapshot($user);

        return $snapshot['enabled'] ? $snapshot['version'] : null;
    }

    public function update(Request $request, User $user, int $expected, bool $enabled): void
    {
        DB::transaction(function () use ($request, $user, $expected, $enabled): void {
            AccessMutationLock::acquire();
            $fresh = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($fresh->isActive() && $fresh->hasVerifiedEmail() && in_array(app(PortalSession::class)->stateForUser($request, $fresh), ['authenticated', 'team_workspace'], true), 403);
            abort_unless($this->available($fresh), 404);
            abort_if($enabled && ! $this->pushAvailable($fresh), 422);
            $current = $this->snapshot($fresh);
            abort_unless($current['version'] === $expected && $expected < NoticePreferenceSnapshot::MAX_VERSION, 409);
            if ($current['enabled'] === $enabled) {
                return;
            }
            $values = ['notice_version' => $expected + 1, 'news_push_enabled' => $enabled, 'notice_updated_at' => now()];
            app(NotificationPreferences::class)->storeLocked($fresh, $expected, $values);
        });
    }
}
