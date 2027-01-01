<?php

namespace App\Services\Announcements;

use App\Models\User;
use App\Services\Access\AccessMutationLock;
use App\Services\Auth\PortalSession;
use App\Services\Notifications\NoticePreferenceSnapshot;
use App\Services\Notifications\NotificationPreferences;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class AnnouncementEmailPreferences
{
    public function available(User $user): bool
    {
        return app(AnnouncementNotificationPreferences::class)->available($user) && app(AnnouncementEmailCapability::class)->enabled();
    }

    /** @return array{enabled:bool,consent_version:int} */
    public function snapshot(User $user): array
    {
        return NoticePreferenceSnapshot::read($user)->announcementEmail();
    }

    public function update(Request $request, User $user, int $expected, bool $enabled): void
    {
        DB::transaction(function () use ($request, $user, $expected, $enabled): void {
            AccessMutationLock::acquire();
            $fresh = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($fresh->isActive() && $fresh->hasVerifiedEmail() && in_array(app(PortalSession::class)->stateForUser($request, $fresh), ['authenticated', 'team_workspace'], true), 403);
            abort_unless(app(AnnouncementNotificationPreferences::class)->available($fresh), 404);
            abort_if($enabled && ! $this->available($fresh), 422, 'Announcement email is unavailable.');
            $snapshot = NoticePreferenceSnapshot::read($fresh);
            $version = $snapshot->version();
            $current = $snapshot->announcementEmail();
            abort_unless($version === $expected && $expected < NoticePreferenceSnapshot::MAX_VERSION && $current['consent_version'] < NoticePreferenceSnapshot::MAX_VERSION, 409);
            if ($current['enabled'] === $enabled) {
                return;
            }
            $values = ['notice_version' => $expected + 1, 'news_email_enabled' => $enabled, 'news_email_version' => $current['consent_version'] + 1, 'notice_updated_at' => now()];
            app(NotificationPreferences::class)->storeLocked($fresh, $expected, $values);
        });
    }
}
