<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\InvitationService;
use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Realtime\Presence;
use App\Teams\TeamAccess;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class DashboardController
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly InstallationProfile $installation,
        private readonly TeamWorkspaceAccess $workspace,
        private readonly TeamAccess $teamAccess,
        private readonly InvitationService $invitations,
        private readonly Presence $presence,
    ) {}

    public function summary(Request $request): JsonResponse
    {
        abort_unless($this->portal->state($request) === 'authenticated', 403);
        $actor = $this->portal->user();
        abort_unless($actor !== null, 401);
        $grants = $this->portal->grantedCapabilities($actor);
        $canView = in_array('users.view', $grants, true);
        $teamsOn = $this->installation->verifyMarker() === TeamsMode::TeamWorkspace;
        $accounts = null;
        $teams = null;
        $pending = null;
        if ($canView) {
            $stats = DB::table('users')->useWritePdo()->selectRaw('COUNT(*) AS total, COUNT(deactivated_at) AS inactive')->first();
            abort_unless($stats !== null, 503);
            $total = (int) $stats->total;
            $active = $total - (int) $stats->inactive;
            $online = $this->online(DB::table('users')->useWritePdo()->whereNull('deactivated_at')->whereNotNull('email_verified_at'), 'users', 'application');
            $accounts = ['total' => $total, 'active' => $active, 'online' => $online !== null && $online <= $active ? $online : null];
        }
        if ($teamsOn && $this->teamAccess->global($actor)) {
            $stats = DB::table('teams')->useWritePdo()->selectRaw('COUNT(*) AS total, SUM(CASE WHEN active THEN 1 ELSE 0 END) AS active')->first();
            abort_unless($stats !== null, 503);
            $teams = ['total' => (int) $stats->total, 'active' => (int) $stats->active];
        }
        if ($canView && in_array('users.invitations.manage', $grants, true) && $this->invitations->available()) {
            $pending = $this->invitations->pendingApplicationCount($request);
        }

        return response()->json([
            'accounts' => $accounts,
            'teams' => $teams,
            'pending_invitations' => $pending,
            'can_review_requests' => $canView && ! $teamsOn && in_array('users.requests.manage', $grants, true),
        ]);
    }

    public function teamSummary(Request $request, string $team): JsonResponse
    {
        // Only server-declared workspace routes reach this exact scoped read.
        abort_unless(TeamWorkspaceAccess::scopedRequest($request), 404);
        $actor = $this->workspace->actor($request);
        $record = Team::query()->useWritePdo()->whereKey($team)->where('active', true)->firstOrFail();
        $this->teamAccess->authorize($actor, $record, 'view_members', workspace: true);
        $members = DB::table('team_memberships as membership')->useWritePdo()
            ->join('users as account', 'account.id', '=', 'membership.user_id')
            ->where('membership.team_id', $team)->where('membership.active', true)
            ->whereNull('account.deactivated_at')->whereNotNull('account.email_verified_at');
        $total = (clone $members)->distinct()->count('account.id');
        $online = $this->online($members, 'account', 'team:'.$team);

        return response()->json(['team_id' => $team, 'members' => $total, 'online' => $online !== null && $online <= $total ? $online : null]);
    }

    private function online(Builder $cohort, string $alias, string $scope): ?int
    {
        if (! $this->presence->enabled()) {
            return null;
        }
        // One bounded read proves completeness; no page is counted as the total.
        $rows = $cohort->distinct()->orderBy($alias.'.id')->limit(Presence::MAX_ACCOUNT_BATCH + 1)
            ->get([$alias.'.id as id', $alias.'.access_revision as access_revision']);
        if ($rows->count() > Presence::MAX_ACCOUNT_BATCH) {
            return null;
        }
        $ids = $rows->map(fn ($row): string => (string) $row->id)->all();
        $revisions = $rows->map(fn ($row): string => (string) $row->id.':'.(string) $row->access_revision)->implode(',');

        return $this->presence->onlineCount($ids, $scope.':'.$revisions);
    }
}
