<?php

namespace App\Access;

use App\Auth\PortalSession;
use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\User;
use App\Queries\Admissions\AccessRequestQuery;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class AccessRequestService
{
    public function __construct(private readonly AdmissionAccess $access, private readonly AccessRequestQuery $readModel) {}

    public function own(Request $request): array
    {
        return $this->readModel->own($request);
    }

    public function targets(Request $request): array
    {
        return $this->readModel->targets($request);
    }

    public function create(Request $request, ?string $teamId, ?string $reason): array
    {
        $id = DB::transaction(function () use ($request, $teamId, $reason): string {
            AccessMutationLock::acquire();
            $actor = $this->access->actor($request, lock: true);
            abort_unless(app(PortalSession::class)->state($request) === 'access_required', 403);
            $teams = $this->access->teamsEnabled();
            abort_unless($teams === ($teamId !== null), 404);
            // A security-complete no-entry account may address only an explicit active opt-in target.
            // Query the authorized set before resolving a private team identifier, under the shared lock.
            if ($teams && ! $this->access->canDiscoverTeams($actor)) {
                abort_unless(Team::query()->whereKey($teamId)->where('active', true)->where('access_requests_open', true)->exists(), 404);
            }
            $team = $this->access->team($teamId, lock: true);
            $this->assertRequestEligibility($actor, $team);
            abort_if(DB::table('portal_access_requests')->where('pending_user_id', $actor->getKey())->exists(), 409, 'You already have a pending access request.');
            $id = (string) Str::uuid7();
            DB::table('portal_access_requests')->insert([
                'id' => $id, 'user_id' => $actor->getKey(), 'pending_user_id' => $actor->getKey(),
                'scope' => $team === null ? 'app' : 'team', 'team_id' => $teamId, 'state' => 'pending',
                'request_reason' => $reason, 'version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->access->record('access_request', $id, $actor, 'submitted', 1);

            return $id;
        });

        return ['request' => $this->read($id, manager: false)];
    }

    public function cancel(Request $request, string $id, int $version): array
    {
        DB::transaction(function () use ($request, $id, $version): void {
            AccessMutationLock::acquire();
            $actor = $this->access->actor($request, lock: true);
            $row = DB::table('portal_access_requests')->where('id', $id)->where('user_id', $actor->getKey())->lockForUpdate()->firstOrFail();
            $this->assertPending($row, $version);
            $this->resolve($row, $actor, 'cancelled');
        });

        return ['request' => $this->read($id, manager: false)];
    }

    public function listing(Request $request, ?string $teamId): array
    {
        return $this->readModel->listing($request, $teamId);
    }

    public function eligibleRoles(Request $request, ?string $teamId, string $id, string $search): array
    {
        $actor = $this->access->actor($request, manager: true);
        $team = $this->access->team($teamId);
        $this->access->authorizeManager($actor, $team, invitation: false, workspace: TeamWorkspaceAccess::scopedRequest($request));
        $row = $this->query($teamId)->where('id', $id)->where('state', 'pending')->firstOrFail();
        $target = User::query()->whereKey($row->user_id)->firstOrFail();
        abort_if($actor->is($target), 403);
        $this->assertRequestEligibility($target, $team);
        $roles = $team === null
            ? DB::table('roles')->join('app_role_definitions as definition', 'definition.role_id', '=', 'roles.id')
                ->where('roles.guard_name', 'web')->whereNull('definition.system_kind')->whereNull('definition.archived_at')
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

    public function review(Request $request, ?string $teamId, string $id, int $version, bool $approve, ?string $roleId, ?int $roleVersion, ?string $reason): array
    {
        DB::transaction(function () use ($request, $teamId, $id, $version, $approve, $roleId, $roleVersion, $reason): void {
            AccessMutationLock::acquire();
            $actor = $this->access->actor($request, manager: true, lock: true);
            $this->access->freshProof($request);
            $team = $this->access->team($teamId, lock: true);
            $this->access->authorizeManager($actor, $team, invitation: false, workspace: TeamWorkspaceAccess::scopedRequest($request));
            $row = $this->query($teamId)->where('id', $id)->lockForUpdate()->firstOrFail();
            $this->assertPending($row, $version);
            $target = User::query()->whereKey($row->user_id)->lockForUpdate()->firstOrFail();
            abort_if($actor->is($target), 403);
            if ($this->admitted($target)) {
                $this->resolve($row, $actor, 'superseded');

                return;
            }
            if ($approve) {
                abort_unless($roleId !== null && $roleVersion !== null, 422, 'Choose an eligible role.');
                $this->assertRequestEligibility($target, $team);
                $role = $this->access->role($actor, $team, $roleId, workspace: TeamWorkspaceAccess::scopedRequest($request));
                abort_unless($role['version'] === $roleVersion, 409, 'The role changed. Reload its current definition.');
                $this->access->eligible($target, $team, $role['permissions'], $roleId, allowTeamOnly: true);
                $this->access->grantLocked($actor, $target, $team, $roleId, 'access_request_approved');
                $this->resolve($row, $actor, 'approved', $roleId, $reason);
            } else {
                abort_unless($roleId === null && $roleVersion === null && filled($reason), 422, 'Provide a reason without assigning a role.');
                $this->resolve($row, $actor, 'rejected', reason: $reason);
            }
        });
        $request->session()->forget('auth.password_confirmed_at');

        return ['request' => $this->read($id, manager: true)];
    }

    public function supersedeByDirectAssignmentLocked(User $actor, User $target, ?Team $team): void
    {
        throw_unless(DB::transactionLevel() > 0, \LogicException::class, 'Request reconciliation requires a transaction.');
        if (! $this->admitted($target)) {
            return;
        }
        $row = DB::table('portal_access_requests')->where('pending_user_id', $target->getKey())->where('state', 'pending')->lockForUpdate()->first();
        if ($row !== null) {
            $this->assertPending($row, (int) $row->version);
            $this->resolve($row, $actor, 'superseded');
        }
    }

    private function assertRequestEligibility(User $target, ?Team $team): void
    {
        abort_unless($target->isActive() && $target->hasVerifiedEmail(), 403);
        abort_if($this->admitted($target), 409, 'Access is already available.');
        if ($team === null) {
            abort_if($this->access->hasEntry($target), 409, 'Application access is already available.');

            return;
        }
        abort_unless($this->access->canRequestTeam($target, $team), 409, 'The account is not eligible for this team.');
        abort_if(TeamMembership::query()->where('team_id', $team->getKey())->where('user_id', $target->getKey())->where('active', true)->exists(), 409, 'The account already belongs to this team.');
    }

    private function admitted(User $target): bool
    {
        return $this->access->hasEntry($target) || app(TeamWorkspaceAccess::class)->hasEligibleWorkspace($target);
    }

    private function query(?string $teamId): Builder
    {
        return $this->readModel->scoped($teamId);
    }

    private function read(string $id, bool $manager): array
    {
        return $this->readModel->present(DB::table('portal_access_requests')->useWritePdo()->where('id', $id)->firstOrFail(), $manager);
    }

    private function assertPending(stdClass $row, int $version): void
    {
        abort_unless($row->state === 'pending' && $row->pending_user_id !== null && (int) $row->version === $version && $version < 9007199254740990, 409, 'The request changed. Reload it.');
    }

    private function resolve(stdClass $row, User $actor, string $state, ?string $roleId = null, ?string $reason = null): void
    {
        $version = (int) $row->version + 1;
        $changed = DB::table('portal_access_requests')->where('id', $row->id)->where('version', $row->version)->where('state', 'pending')->update([
            'state' => $state, 'pending_user_id' => null, 'version' => $version,
            'app_role_id' => $state === 'approved' && $row->scope === 'app' ? $roleId : null,
            'team_role_id' => $state === 'approved' && $row->scope === 'team' ? $roleId : null,
            'reviewed_by_user_id' => in_array($state, ['cancelled', 'superseded'], true) ? null : $actor->getKey(),
            'review_reason' => $reason, 'resolved_at' => now(), 'updated_at' => now(),
        ]);
        abort_unless($changed === 1, 409, 'The request changed. Reload it.');
        $this->access->record('access_request', (string) $row->id, $actor, $state, $version);
    }
}
