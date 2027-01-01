<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Roles\AssignUserAppRoles;
use App\Enums\Installation\TeamsMode;
use App\Http\Requests\Api\V1\RecoverUserSecurityRequest;
use App\Http\Requests\Api\V1\RevokeUserSessionsRequest;
use App\Http\Requests\Api\V1\UpdateUserAppRolesRequest;
use App\Http\Requests\Api\V1\UpdateUserStatusRequest;
use App\Http\Requests\Api\V1\UserDirectoryRequest;
use App\Models\User;
use App\Queries\Users\UserDetailQuery;
use App\Queries\Users\UserDirectoryQuery;
use App\Services\Access\UserAdministrationAccess;
use App\Services\Access\UserAdministrationMutation;
use App\Services\Installation\InstallationProfile;
use App\Support\CanonicalUserId;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class UserController
{
    public function __construct(
        private readonly InstallationProfile $profile,
        private readonly UserDirectoryQuery $directory,
        private readonly UserDetailQuery $details,
        private readonly UserAdministrationAccess $access,
        private readonly UserAdministrationMutation $mutations,
    ) {}

    public function index(UserDirectoryRequest $request): JsonResponse
    {
        $actor = $request->actor();
        $filters = $request->validated();
        $directoryPage = $this->directory->page($filters);
        $rows = $directoryPage['rows'];
        $summaries = $this->directory->summaries($rows->all(), includePresence: true);
        $actions = $this->access->actions($actor);
        $targets = ($actions['can_manage'] || $actions['can_assign'] || $actions['can_recover_security'])
            ? User::query()->useWritePdo()->with(['roles.permissions', 'permissions'])->withCount('passkeys')->whereIn('id', $rows->pluck('id'))->get()->keyBy('id')
            : collect();
        $protected = $this->access->protectedAccounts([$actor->getKey(), ...$rows->pluck('id')->all()]);
        $summaries = array_map(function (array $summary) use ($actor, $actions, $targets, $protected): array {
            $target = $targets->get($summary['id']);

            return [...$summary, ...$this->access->accountActions($actor, $target, $actions, $protected)];
        }, $summaries);
        $stats = $this->directory->statistics();
        $roleFilters = $this->directory->roleFilters(trim($filters['role_q'] ?? ''));

        return response()->json([
            'data' => $summaries,
            'meta' => $directoryPage['meta'],
            'stats' => $stats,
            'teams_enabled' => $this->profile->verifyMarker() === TeamsMode::TeamWorkspace,
            ...$roleFilters,
            ...$this->access->actions($actor),
        ]);
    }

    public function show(Request $request, string $user): JsonResponse
    {
        $actor = $this->access->actor($request);

        return $this->detail(CanonicalUserId::parse($user), $actor);
    }

    public function updateAppRoles(UpdateUserAppRolesRequest $request, string $user, AssignUserAppRoles $assign): JsonResponse
    {
        $actor = $request->actor();
        $id = $request->targetId();
        /** @var array{version:int,role_ids:list<string>} $validated */
        $validated = $request->validated();
        $assign->execute($request, $actor, $id, $validated);

        return $this->detail($id, $actor);
    }

    public function updateStatus(UpdateUserStatusRequest $request, string $user): JsonResponse
    {
        $actor = $request->actor();
        $id = $request->targetId();
        /** @var array{version:int,active:bool,reason:string} $validated */
        $validated = $request->validated();
        $this->mutations->updateStatus($request, $actor, $id, $validated);

        return $this->detail($id, $actor);
    }

    public function revokeSessions(RevokeUserSessionsRequest $request, string $user): JsonResponse
    {
        $actor = $request->actor();
        $id = $request->targetId();
        /** @var array{version:int,reason:string} $validated */
        $validated = $request->validated();
        $this->mutations->revokeSessions($request, $actor, $id, $validated);

        return $this->detail($id, $actor);
    }

    public function resetAuthenticator(RecoverUserSecurityRequest $request, string $user): JsonResponse
    {
        $actor = $request->actor();
        $id = $request->targetId();
        /** @var array{version:int,reason:string,current_password:string} $validated */
        $validated = $request->validated();
        $this->mutations->resetAuthenticator($request, $actor, $id, $validated);

        return $this->detail($id, $actor);
    }

    public function removePasskeys(RecoverUserSecurityRequest $request, string $user): JsonResponse
    {
        $actor = $request->actor();
        $id = $request->targetId();
        /** @var array{version:int,reason:string,current_password:string} $validated */
        $validated = $request->validated();
        $this->mutations->removePasskeys($request, $actor, $id, $validated);

        return $this->detail($id, $actor);
    }

    private function detail(string $id, User $actor): JsonResponse
    {
        return response()->json($this->details->detail($id, $actor));
    }
}
