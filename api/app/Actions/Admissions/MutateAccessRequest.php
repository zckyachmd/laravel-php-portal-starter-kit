<?php

namespace App\Actions\Admissions;

use App\Access\AccessMutationLock;
use App\Access\AdmissionAccess;
use App\Auth\PortalSession;
use App\Models\Team;
use App\Models\User;
use App\Queries\Admissions\AccessRequestQuery;
use App\Services\Access\AccessRequestEligibility;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final class MutateAccessRequest
{
    public function __construct(private readonly AdmissionAccess $access, private readonly AccessRequestQuery $readModel, private readonly AccessRequestEligibility $eligibility) {}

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
            $this->eligibility->assertRequestEligibility($actor, $team);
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
            if ($this->eligibility->admitted($target)) {
                $this->resolve($row, $actor, 'superseded');

                return;
            }
            if ($approve) {
                abort_unless($roleId !== null && $roleVersion !== null, 422, 'Choose an eligible role.');
                $this->eligibility->assertRequestEligibility($target, $team);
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
        if (! $this->eligibility->admitted($target)) {
            return;
        }
        $row = DB::table('portal_access_requests')->where('pending_user_id', $target->getKey())->where('state', 'pending')->lockForUpdate()->first();
        if ($row !== null) {
            $this->assertPending($row, (int) $row->version);
            $this->resolve($row, $actor, 'superseded');
        }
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
