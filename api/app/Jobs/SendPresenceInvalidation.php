<?php

namespace App\Jobs;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Realtime\Invalidation;
use App\Services\Realtime\Presence;
use App\Services\Realtime\RealtimeSession;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Throwable;

final class SendPresenceInvalidation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    private const SESSION_BUDGET = 512;

    private const TEAM_BUDGET = 64;

    public int $tries = 1;

    public int $timeout = 5;

    public function __construct(public string $accountId, public int $version)
    {
        $this->onConnection('database')->onQueue('realtime');
    }

    public function handle(PortalSession $portal, Presence $presence, TeamAccess $access, InstallationProfile $profile): void
    {
        if (! $presence->enabled()) {
            return;
        }
        $teamIds = [];
        if ($profile->verifyMarker() === TeamsMode::TeamWorkspace) {
            $teamIds = TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                ->where('membership.user_id', $this->accountId)->where('team.active', true)
                ->limit(self::TEAM_BUDGET)->pluck('team.id')->map(fn ($id): string => (string) $id)->all();
        }
        $seen = 0;
        DB::connection(config('session.connection'))->table(config('session.table'))->useWritePdo()
            ->whereNotNull('user_id')->where('last_activity', '>', now()->subMinutes((int) config('session.lifetime'))->timestamp)
            ->select(['id', 'user_id'])->chunkById(32, function (Collection $rows) use ($portal, $access, $teamIds, &$seen): bool {
                $channels = [];
                foreach ($rows as $row) {
                    if (++$seen > self::SESSION_BUDGET) {
                        $this->publish($channels);

                        return false;
                    }
                    if (! is_string($row->id)) {
                        continue;
                    }
                    $user = User::query()->useWritePdo()->find($row->user_id);
                    if (! $user instanceof User || ! $user->isActive() || ! $user->hasVerifiedEmail()) {
                        continue;
                    }
                    // Eliminate unrelated viewers before loading their stored session proof.
                    $grants = $portal->grantedCapabilities($user);
                    $globalUsers = in_array(PortalSession::ENTRY_PERMISSION, $grants, true) && in_array('users.view', $grants, true);
                    if (! $globalUsers && ! $this->canViewTeamMember($user, 'authenticated', $teamIds, $access)) {
                        continue;
                    }
                    $state = RealtimeSession::admittedState($user, $row->id, $portal);
                    if ($state === null) {
                        continue;
                    }
                    if (($state === 'authenticated' && in_array('users.view', $portal->grantedCapabilities($user), true))
                        || $this->canViewTeamMember($user, $state, $teamIds, $access)) {
                        $channels[] = Invalidation::channel($user, $row->id);
                    }
                }
                $this->publish($channels);

                return true;
            });
    }

    /** @param list<string> $teamIds */
    private function canViewTeamMember(User $user, string $state, array $teamIds, TeamAccess $access): bool
    {
        if ($teamIds === []) {
            return false;
        }
        // Global Team directory viewers may read any exact active member list.
        if ($state === 'authenticated' && $access->global($user)) {
            return true;
        }
        $shared = TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
            ->where('membership.user_id', $user->getKey())->where('team.active', true)->whereIn('team.id', $teamIds)->pluck('team.id');
        foreach (Team::query()->useWritePdo()->whereIn('id', $shared)->where('active', true)->get() as $team) {
            if ($access->capabilities($user, $team, workspace: true)['view_members']) {
                return true;
            }
        }

        return false;
    }

    /** @param list<string> $channels */
    private function publish(array $channels): void
    {
        if ($channels === []) {
            return;
        }
        try {
            Broadcast::connection('reverb')->broadcast($channels, 'portal.invalidate', ['topic' => 'presence', 'version' => $this->version]);
        } catch (Throwable) {
            throw new RuntimeException('Presence invalidation unavailable.');
        }
    }
}
