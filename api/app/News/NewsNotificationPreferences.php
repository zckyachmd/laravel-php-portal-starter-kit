<?php

namespace App\News;

use App\Access\AccessMutationLock;
use App\Auth\PortalSession;
use App\Inbox\Push\PushConfiguration;
use App\Models\User;
use App\Services\Settings\RuntimeSettings;
use App\Settings\NewsSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

final class NewsNotificationPreferences
{
    public function __construct(
        private readonly NewsNoticeAccess $access,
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
        $row = DB::table('account_notification_preferences')->useWritePdo()->where('user_id', $user->getKey())->first(['version', 'news_push_enabled']);
        if ($row === null) {
            return ['version' => 1, 'enabled' => false];
        }
        $version = (int) $row->version;
        abort_unless($version >= 1 && $version <= 9007199254740990, 503);
        $enabled = match ($row->news_push_enabled) {
            true, 1, '1', 't' => true,
            false, 0, '0', 'f' => false,
            default => abort(503),
        };

        return ['version' => $version, 'enabled' => $enabled];
    }

    public function pushAvailable(User $user): bool
    {
        try {
            return $this->available($user) && $this->settings->read(NewsSettings::class)->push_enabled && $this->push->credentials() !== null;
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
            abort_unless($current['version'] === $expected && $expected < 9007199254740990, 409);
            if ($current['enabled'] === $enabled) {
                return;
            }
            $row = DB::table('account_notification_preferences')->where('user_id', $fresh->getKey())->lockForUpdate()->first();
            if ($row === null) {
                DB::table('account_notification_preferences')->insert(['user_id' => $fresh->getKey(), 'version' => $expected + 1,
                    'news_push_enabled' => $enabled, 'created_at' => now(), 'updated_at' => now()]);
            } else {
                abort_unless(DB::table('account_notification_preferences')->where('user_id', $fresh->getKey())->where('version', $expected)->update([
                    'version' => $expected + 1, 'news_push_enabled' => $enabled, 'updated_at' => now(),
                ]) === 1, 409);
            }
        });
    }
}
