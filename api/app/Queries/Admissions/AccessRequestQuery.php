<?php

namespace App\Queries\Admissions;

use App\Models\AccessRequest;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Services\Access\AccessRequestEligibility;
use App\Services\Access\AdmissionAccess;
use App\Services\Auth\PortalSession;
use App\Services\Teams\TeamWorkspaceAccess;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class AccessRequestQuery
{
    public function __construct(private readonly AdmissionAccess $access, private readonly AccessRequestEligibility $eligibility) {}

    public function own(Request $request): array
    {
        $actor = $this->access->actor($request);
        $row = $actor->accessRequests()->getQuery()->useWritePdo()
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
        // Only after the existing manager authorization: load the bounded page's labels
        // from the primary, never a complete user, and never a team relation in SingleWorkspace.
        $query = AccessRequest::query()->forAudience($teamId)->useWritePdo()
            ->with(['requester' => fn (BelongsTo $relation) => $relation->useWritePdo()->select(['id', 'name', 'email'])]);
        if ($teamId === null) {
            $query->with(['appRole' => fn (BelongsTo $relation) => $relation->useWritePdo()->select(['id', 'name'])]);
        } else {
            $query->with([
                'team' => fn (BelongsTo $relation) => $relation->useWritePdo()->whereKey($teamId)->select(['id', 'name']),
                'teamRole' => fn (BelongsTo $relation) => $relation->useWritePdo()->where('team_id', $teamId)->select(['id', 'name', 'team_id']),
            ]);
        }
        $page = $query->orderByDesc('created_at')->orderByDesc('id')->paginate(30);

        return ['data' => array_map(fn (AccessRequest $row): array => $this->project($row, manager: true, authorizedListingTeamId: $teamId), $page->items()), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()];
    }

    /** Exact scope predicate only; callers must enforce their existing actor/manager checks first. */
    public function eligibleRoles(Request $request, ?string $teamId, string $id, string $search): array
    {
        $actor = $this->access->actor($request, manager: true);
        $team = $this->access->team($teamId);
        $this->access->authorizeManager($actor, $team, invitation: false, workspace: TeamWorkspaceAccess::scopedRequest($request));
        $row = $this->scoped($teamId)->where('id', $id)->where('state', 'pending')->firstOrFail();
        $target = User::query()->whereKey($row->user_id)->firstOrFail();
        abort_if($actor->is($target), 403);
        $this->eligibility->assertRequestEligibility($target, $team);
        $roles = $team === null
            ? DB::table('roles')->whereNotNull('roles.name_key')
                ->where('roles.guard_name', 'web')->whereNull('roles.system_kind')->whereNull('roles.archived_at')
                ->select('roles.id', 'roles.name')
            : DB::table('team_roles')->where('team_id', $team->getKey())->where('active', true)->select('id', 'name');
        if ($search !== '') {
            $roles->whereRaw('LOWER(name) LIKE ?', ['%'.Str::lower($search).'%']);
        }
        $items = [];
        foreach ($roles->orderBy('name')->orderBy($team === null ? 'roles.id' : 'id')->limit(200)->get() as $record) {
            try {
                $role = $this->access->role($actor, $team, (string) $record->id, workspace: TeamWorkspaceAccess::scopedRequest($request));
                $this->access->eligible($target, $team, $role['permissions'], (string) $record->id, allowTeamOnly: true);
                $items[] = ['id' => (string) $record->id, 'name' => $role['name'], 'version' => $role['version']];
            } catch (HttpExceptionInterface $exception) {
                if ($exception->getStatusCode() >= 500) {
                    throw $exception;
                }

                continue;
            } catch (ValidationException|ModelNotFoundException) {
                continue;
            }
        }

        return ['items' => $items];
    }

    public function scoped(?string $teamId): Builder
    {
        return AccessRequest::query()->forAudience($teamId)->toBase()->useWritePdo();
    }

    /** Project a row already selected by an authorized owner/manager boundary. */
    public function present(stdClass|AccessRequest $row, bool $manager): array
    {
        return $this->project($row, $manager);
    }

    /** Only listing() may reuse the exact already-authorized team label for its bounded page. */
    private function project(stdClass|AccessRequest $row, bool $manager, ?string $authorizedListingTeamId = null): array
    {
        $teamId = $row->team_id === null ? null : (string) $row->team_id;
        $roleId = $row->scope === 'app' ? $row->app_role_id : $row->team_role_id;
        $roleName = $roleId === null ? null : $this->roleName($row, $roleId, $teamId);
        $user = $manager ? $this->requester($row) : null;
        $teamName = null;
        if ($teamId !== null) {
            if ($authorizedListingTeamId === $teamId && $row instanceof AccessRequest && $row->relationLoaded('team')) {
                $teamName = $row->team?->name;
            } elseif ($this->access->teamsEnabled()) {
                $teamName = $row instanceof AccessRequest && $row->relationLoaded('team') ? $row->team?->name : DB::table('teams')->where('id', $teamId)->value('name');
            }
        }

        return [
            'id' => (string) $row->id, 'user_id' => (string) $row->user_id,
            'scope' => (string) $row->scope, 'team_id' => $teamId,
            'team_name' => $teamName,
            'state' => (string) $row->state, 'role_id' => $roleId !== null ? (string) $roleId : null,
            'role_name' => $roleName, 'request_reason' => $row->request_reason, 'version' => (int) $row->version,
            'created_at' => CarbonImmutable::parse($row->created_at)->utc()->toIso8601String(),
            ...($manager ? ['user_name' => $user->name, 'user_email' => $user->email, 'review_reason' => $row->review_reason] : []),
        ];
    }

    private function roleName(stdClass|AccessRequest $row, int|string $roleId, ?string $teamId): ?string
    {
        if ($row instanceof AccessRequest) {
            if ($row->scope === 'app' && $row->relationLoaded('appRole')) {
                return $row->appRole?->name;
            }
            if ($row->scope === 'team' && $row->relationLoaded('teamRole')) {
                return $row->teamRole?->name;
            }
        }

        return $row->scope === 'app' ? DB::table('roles')->where('id', $roleId)->value('name') : DB::table('team_roles')->where('team_id', $teamId)->where('id', $roleId)->value('name');
    }

    private function requester(stdClass|AccessRequest $row): User
    {
        if ($row instanceof AccessRequest && $row->relationLoaded('requester')) {
            return $row->requester ?? throw (new ModelNotFoundException)->setModel(User::class, [$row->user_id]);
        }

        return User::query()->whereKey($row->user_id)->firstOrFail(['id', 'name', 'email']);
    }
}
