<?php

namespace App\Access;

use App\Actions\Admissions\MutateAccessRequest;
use App\Models\Team;
use App\Models\User;
use App\Queries\Admissions\AccessRequestQuery;
use App\Services\Access\AccessRequestEligibility;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class AccessRequestService
{
    public function __construct(private readonly AdmissionAccess $access, private readonly AccessRequestQuery $readModel, private readonly AccessRequestEligibility $eligibility, private readonly MutateAccessRequest $mutations) {}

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
        return $this->mutations->create($request, $teamId, $reason);
    }

    public function cancel(Request $request, string $id, int $version): array
    {
        return $this->mutations->cancel($request, $id, $version);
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
        $this->eligibility->assertRequestEligibility($target, $team);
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
        return $this->mutations->review($request, $teamId, $id, $version, $approve, $roleId, $roleVersion, $reason);
    }

    public function supersedeByDirectAssignmentLocked(User $actor, User $target, ?Team $team): void
    {
        $this->mutations->supersedeByDirectAssignmentLocked($actor, $target, $team);
    }

    private function query(?string $teamId): Builder
    {
        return $this->readModel->scoped($teamId);
    }
}
