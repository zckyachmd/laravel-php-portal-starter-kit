<?php

namespace App\Queries\Admissions;

use App\Access\AdmissionAccess;
use App\Auth\PortalSession;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Teams\TeamWorkspaceAccess;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use stdClass;

final class AccessRequestQuery
{
    public function __construct(private readonly AdmissionAccess $access) {}

    public function own(Request $request): array
    {
        $actor = $this->access->actor($request);
        $row = DB::table('portal_access_requests')->useWritePdo()->where('user_id', $actor->getKey())
            ->orderByDesc('created_at')->orderByDesc('id')->first();

        return ['request' => $row !== null ? $this->present($row, manager: false) : null];
    }

    public function targets(Request $request): array
    {
        $actor = $this->access->actor($request);
        abort_unless(app(PortalSession::class)->state($request) === 'access_required', 403);
        if (! $this->access->teamsEnabled()) {
            return ['scope' => 'app', 'teams' => []];
        }
        $query = Team::query()->where('active', true)->whereNotIn('id', TeamMembership::query()
            ->where('user_id', $actor->getKey())->where('active', true)->select('team_id'));
        if (! $this->access->canDiscoverTeams($actor)) {
            $query->where('access_requests_open', true);
        }
        $teams = $query->orderBy('name')->orderBy('id')->limit(100)->get(['id', 'name']);

        return ['scope' => 'team', 'teams' => $teams->map(fn (Team $team): array => ['id' => (string) $team->getKey(), 'name' => $team->name])->all()];
    }

    public function listing(Request $request, ?string $teamId): array
    {
        $actor = $this->access->actor($request, manager: true);
        $team = $this->access->team($teamId);
        $this->access->authorizeManager($actor, $team, invitation: false, workspace: TeamWorkspaceAccess::scopedRequest($request));
        $page = $this->scoped($teamId)->orderByDesc('created_at')->orderByDesc('id')->paginate(30);

        return ['data' => array_map(fn (stdClass $row): array => $this->present($row, manager: true), $page->items()), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()];
    }

    /** Exact scope predicate only; callers must enforce their existing actor/manager checks first. */
    public function scoped(?string $teamId): Builder
    {
        return DB::table('portal_access_requests')->useWritePdo()->where('scope', $teamId === null ? 'app' : 'team')->where('team_id', $teamId);
    }

    /** Project a row already selected by an authorized owner/manager boundary. */
    public function present(stdClass $row, bool $manager): array
    {
        $teamId = $row->team_id === null ? null : (string) $row->team_id;
        $roleId = $row->scope === 'app' ? $row->app_role_id : $row->team_role_id;
        $roleName = $roleId === null ? null : ($row->scope === 'app' ? DB::table('roles')->where('id', $roleId)->value('name') : DB::table('team_roles')->where('team_id', $teamId)->where('id', $roleId)->value('name'));
        $user = $manager ? User::query()->whereKey($row->user_id)->firstOrFail(['id', 'name', 'email']) : null;

        return [
            'id' => (string) $row->id, 'user_id' => (string) $row->user_id,
            'scope' => (string) $row->scope, 'team_id' => $teamId,
            'team_name' => $teamId !== null && $this->access->teamsEnabled() ? DB::table('teams')->where('id', $teamId)->value('name') : null,
            'state' => (string) $row->state, 'role_id' => $roleId !== null ? (string) $roleId : null,
            'role_name' => $roleName, 'request_reason' => $row->request_reason, 'version' => (int) $row->version,
            'created_at' => CarbonImmutable::parse($row->created_at)->utc()->toIso8601String(),
            ...($manager ? ['user_name' => $user->name, 'user_email' => $user->email, 'review_reason' => $row->review_reason] : []),
        ];
    }
}
