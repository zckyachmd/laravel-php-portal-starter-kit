<?php

namespace App\Inbox;

use App\Access\AccessMutationLock;
use App\Auth\PortalSession;
use App\Inbox\Push\PushConfiguration;
use App\Models\User;
use App\Services\Operations\OperationsAccess;
use App\Services\Operations\OperationsExports;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

final class NotificationPreferences
{
    private const MAX_VERSION = 9007199254740990;

    public function __construct(
        private readonly PortalSession $portal,
        private readonly PushConfiguration $push,
        private readonly OperationsAccess $operations,
        private readonly OperationsExports $exports,
    ) {}

    /** @return array{version:int,export_push_enabled:bool,explicit:bool} */
    private function snapshot(User $user): array
    {
        $row = DB::table('account_notification_preferences')->useWritePdo()->where('user_id', $user->getKey())->first(['version', 'export_push_enabled']);
        if ($row === null) {
            // Missing means the default preference; an existing false is an explicit opt-out.
            return ['version' => 1, 'export_push_enabled' => true, 'explicit' => false];
        }
        $version = (int) $row->version;
        abort_unless($version >= 1 && $version <= self::MAX_VERSION, 503, 'Notification preferences are unavailable.');
        $enabled = match ($row->export_push_enabled) {
            true, 1, '1', 't' => true,
            false, 0, '0', 'f' => false,
            default => abort(503, 'Notification preferences are unavailable.'),
        };

        return ['version' => $version, 'export_push_enabled' => $enabled, 'explicit' => true];
    }

    private function canConfigureExport(User $user): bool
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
            // An unavailable optional feature cannot prevent access to security preferences.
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
        $snapshot = $this->snapshot($user);
        $browserAvailable = $this->push->credentials() !== null;
        $categories = [[
            'key' => NotificationCategory::AccountSecurity->value,
            'channels' => [
                $this->channel(NotificationChannel::InApp, true, false, true),
                $this->channel(NotificationChannel::BrowserPush, true, false, $browserAvailable),
            ],
        ]];
        $exportAvailable = $this->canConfigureExport($user);
        $enabled = $snapshot['export_push_enabled'];
        if ($exportAvailable || ($snapshot['explicit'] && $enabled)) {
            $available = $exportAvailable && $browserAvailable;
            $categories[] = [
                'key' => NotificationCategory::ExportJobs->value,
                'channels' => [
                    $this->channel(NotificationChannel::InApp, true, false, true),
                    $this->channel(NotificationChannel::BrowserPush, $enabled, $available || $enabled, $available),
                ],
            ];
        }

        return ['account_id' => (string) $user->getKey(), 'version' => $snapshot['version'], 'categories' => $categories];
    }

    /** @return array{account_id:string,version:int,categories:list<array{key:string,channels:list<array{key:string,enabled:bool,configurable:bool,available:bool}>}>} */
    public function update(User $user, Request $request, int $expected, bool $enabled): array
    {
        return DB::transaction(function () use ($user, $request, $expected, $enabled): array {
            AccessMutationLock::acquire();
            $locked = User::query()->useWritePdo()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();
            abort_unless(in_array($this->portal->stateForUser($request, $locked), ['authenticated', 'team_workspace'], true)
                && (int) $locked->access_revision === (int) $user->access_revision, 409);
            $snapshot = $this->snapshot($locked);
            abort_unless($this->canConfigureExport($locked) || ($snapshot['explicit'] && $snapshot['export_push_enabled'] && ! $enabled), 403);
            abort_unless($snapshot['version'] === $expected, 409, 'Notification preferences changed. Reload and try again.');
            if ($snapshot['explicit'] && $snapshot['export_push_enabled'] === $enabled) {
                return $this->current($locked);
            }
            abort_if($enabled && $this->push->credentials() === null, 422, 'Browser notifications are unavailable.');
            abort_if($expected >= self::MAX_VERSION, 409);
            DB::table('account_notification_preferences')->updateOrInsert(['user_id' => $locked->getKey()], [
                'version' => $expected + 1,
                'export_push_enabled' => $enabled,
                'updated_at' => now(),
                'created_at' => DB::table('account_notification_preferences')->useWritePdo()->where('user_id', $locked->getKey())->value('created_at') ?? now(),
            ]);

            return $this->current($locked);
        });
    }

    /** The source notice stores the consent version, so turning off and back on cannot revive a queued delivery. */
    public function exportPushVersion(User $user): ?int
    {
        try {
            $snapshot = $this->snapshot($user);

            return $snapshot['export_push_enabled'] ? $snapshot['version'] : null;
        } catch (Throwable) {
            return null;
        }
    }
}
