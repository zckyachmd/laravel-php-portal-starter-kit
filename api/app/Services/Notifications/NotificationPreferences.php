<?php

namespace App\Services\Notifications;

use App\Enums\Notifications\NotificationCategory;
use App\Enums\Notifications\NotificationChannel;
use App\Models\User;
use App\Queries\Announcements\AnnouncementReaderExportSource;
use App\Services\Announcements\AnnouncementEmailPreferences;
use App\Services\Announcements\AnnouncementNotificationPreferences;
use App\Services\Chat\ChatNotificationPreferences;
use App\Services\Notifications\Push\PushConfiguration;
use App\Services\Operations\OperationsAccess;
use App\Services\Operations\OperationsExports;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Support\Facades\DB;
use Throwable;

final class NotificationPreferences
{
    // Required categories now follow device enrollment, not the old optional
    // account preference. Reserve a disjoint generation so every old queued
    // notice (including non-null legacy versions) stays ineligible.
    private const OFFICIAL_EXPORT_POLICY_VERSION = 9007199254740991;

    public function __construct(
        private readonly PushConfiguration $push,
        private readonly OperationsAccess $operations,
        private readonly OperationsExports $exports,
    ) {}

    private function hasExportCategory(User $user): bool
    {
        try {
            if (! $this->exports->available()) {
                return false;
            }
            $readers = app(AnnouncementReaderExportSource::class);
            if ($readers->canExport($user, null)) {
                return true;
            }
            foreach (['activity', 'audit'] as $projection) {
                if ($this->operations->can($user, $projection, export: true)) {
                    return true;
                }
            }
            if (! $this->operations->teamsInstalled()) {
                return false;
            }
            $teams = TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                ->where('membership.user_id', $user->getKey())->where('team.active', true)->select('membership.team_id')->cursor();
            foreach ($teams as $team) {
                if ($readers->canExport($user, (string) $team->team_id)) {
                    return true;
                }
                foreach (['activity', 'audit'] as $projection) {
                    if ($this->operations->can($user, $projection, (string) $team->team_id, export: true)) {
                        return true;
                    }
                }
            }
        } catch (Throwable) {
            // An unavailable export feature cannot prevent access to security preferences.
        }

        return false;
    }

    /** @return array{key:string,enabled:bool,configurable:bool,available:bool} */
    private function channel(NotificationChannel $key, bool $enabled, bool $configurable, bool $available): array
    {
        return ['key' => $key->value, 'enabled' => $enabled, 'configurable' => $configurable, 'available' => $available];
    }

    /** @return array{account_id:string,version:int,categories:list<array{key:string,channels:list<array{key:string,enabled:bool,configurable:bool,available:bool}>}>} */
    public function current(User $user): array
    {
        $snapshot = NoticePreferenceSnapshot::read($user);
        $version = $snapshot->version();
        $browserAvailable = $this->push->credentials() !== null;
        $categories = [[
            'key' => NotificationCategory::AccountSecurity->value,
            'channels' => [
                $this->channel(NotificationChannel::InApp, true, false, true),
                $this->channel(NotificationChannel::BrowserPush, true, false, $browserAvailable),
            ],
        ]];
        if ($this->hasExportCategory($user)) {
            $categories[] = [
                'key' => NotificationCategory::ExportJobs->value,
                'channels' => [
                    $this->channel(NotificationChannel::InApp, true, false, true),
                    $this->channel(NotificationChannel::BrowserPush, true, false, $browserAvailable),
                ],
            ];
        }

        $news = app(AnnouncementNotificationPreferences::class);
        if ($news->available($user)) {
            $available = $news->pushAvailable($user);
            $email = app(AnnouncementEmailPreferences::class);
            $emailEnabled = $snapshot->announcementEmail()['enabled'];
            $emailAvailable = $email->available($user);
            $categories[] = [
                'key' => NotificationCategory::Announcements->value,
                'channels' => [
                    $this->channel(NotificationChannel::InApp, true, false, true),
                    $this->channel(NotificationChannel::BrowserPush, $snapshot->announcementPush(), true, $available),
                    ...($emailAvailable || $emailEnabled ? [$this->channel(NotificationChannel::Email, $emailEnabled, true, $emailAvailable)] : []),
                ],
            ];
        }

        $chat = app(ChatNotificationPreferences::class);
        if ($chat->available($user)) {
            $categories[] = [
                'key' => NotificationCategory::Chat->value,
                'channels' => [
                    $this->channel(NotificationChannel::InApp, true, false, true),
                    $this->channel(NotificationChannel::BrowserPush, $snapshot->chatPush(), true, $chat->pushAvailable($user)),
                ],
            ];
        }

        return ['account_id' => (string) $user->getKey(), 'version' => $version, 'categories' => $categories];
    }

    /** @param array<string, mixed> $values */
    public function storeLocked(User $user, int $expected, array $values): void
    {
        $query = DB::table('user_preferences')->where('user_id', $user->getKey());
        $row = $query->lockForUpdate()->first(['notice_version']);
        if ($row?->notice_version !== null) {
            abort_unless($query->where('notice_version', $expected)->update($values) === 1, 409);

            return;
        }
        abort_unless($expected === 1, 409);
        $initial = $values + [
            'news_push_enabled' => AnnouncementNotificationPreferences::DEFAULT_ENABLED,
            'chat_push_enabled' => ChatNotificationPreferences::DEFAULT_ENABLED,
            'notice_created_at' => now(),
        ];
        DB::table('user_preferences')->upsert([['user_id' => $user->getKey(), ...$initial]], ['user_id'], array_keys($initial));
    }

    /** The source/worker compare this policy generation in addition to actual device consent and current authority. */
    public function exportPushVersion(User $user): ?int
    {
        try {
            if (! $user->isActive() || ! $user->hasVerifiedEmail() || $this->push->credentials() === null) {
                return null;
            }

            return self::OFFICIAL_EXPORT_POLICY_VERSION;
        } catch (Throwable) {
            return null;
        }
    }
}
