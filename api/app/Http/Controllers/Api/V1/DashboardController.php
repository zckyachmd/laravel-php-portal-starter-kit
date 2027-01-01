<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Queries\Teams\TeamReadModel;
use App\Queries\Users\UserDirectoryQuery;
use App\Services\Access\InvitationService;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Realtime\Presence;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class DashboardController
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly InstallationProfile $installation,
        private readonly TeamWorkspaceAccess $workspace,
        private readonly TeamAccess $teamAccess,
        private readonly InvitationService $invitations,
        private readonly Presence $presence,
        private readonly UserDirectoryQuery $users,
        private readonly TeamReadModel $teams,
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
            $stats = $this->users->statistics();
            $total = $stats['total'];
            $active = $stats['active'];
            $online = $this->online($this->users->filtered(['status' => 'active'])->whereNotNull('users.email_verified_at'), 'users', 'application');
            $accounts = ['total' => $total, 'active' => $active, 'online' => $online !== null && $online <= $active ? $online : null];
        }
        if ($teamsOn && $this->teamAccess->global($actor)) {
            $stats = $this->teams->directoryCounts();
            $teams = ['total' => $stats['total'], 'active' => $stats['active']];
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
        $members = $this->teams->eligibleMembersForTeam($record);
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
