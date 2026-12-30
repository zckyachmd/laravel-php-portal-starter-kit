<?php

namespace App\Inbox;

use App\Inbox\Push\PushConfiguration;
use App\Models\User;
use App\News\NewsNotificationPreferences;
use App\Services\Operations\OperationsAccess;
use App\Services\Operations\OperationsExports;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Support\Facades\DB;
use Throwable;

final class NotificationPreferences
{
    private const MAX_VERSION = 9007199254740990;

    // Required categories now follow device enrollment, not the old optional
    // account preference. Reserve a disjoint generation so every old queued
    // notice (including non-null legacy versions) stays ineligible.
    private const OFFICIAL_EXPORT_POLICY_VERSION = 9007199254740991;

    public function __construct(
        private readonly PushConfiguration $push,
        private readonly OperationsAccess $operations,
        private readonly OperationsExports $exports,
    ) {}

    private function legacyVersion(User $user): int
    {
        // Keep the previous row/version available to legacy clients. Never
        // rewrite or delete historical per-category selections.
        $row = DB::table('account_notification_preferences')->useWritePdo()->where('user_id', $user->getKey())->first(['version']);
        $version = $row === null ? 1 : (int) $row->version;
        abort_unless($version >= 1 && $version <= self::MAX_VERSION, 503, 'Notification preferences are unavailable.');

        return $version;
    }

    private function hasExportCategory(User $user): bool
    {
        try {
            if (! $this->exports->available()) {
                return false;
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
        $version = $this->legacyVersion($user);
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

        $news = app(NewsNotificationPreferences::class);
        if ($news->available($user)) {
            $available = $news->pushAvailable($user);
            $categories[] = [
                'key' => NotificationCategory::Announcements->value,
                'channels' => [
                    $this->channel(NotificationChannel::InApp, true, false, true),
                    $this->channel(NotificationChannel::BrowserPush, $news->snapshot($user)['enabled'], true, $available),
                ],
            ];
        }

        return ['account_id' => (string) $user->getKey(), 'version' => $version, 'categories' => $categories];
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
