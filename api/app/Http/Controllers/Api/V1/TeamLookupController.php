<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Requests\Api\V1\TeamCandidateRequest;
use App\Http\Requests\Api\V1\TeamRoleOptionsRequest;
use App\Queries\Teams\TeamReadModel;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\JsonResponse;

final class TeamLookupController
{
    public function __construct(private readonly TeamAccess $access, private readonly TeamReadModel $read) {}

    public function createCandidates(TeamCandidateRequest $request): JsonResponse
    {
        $input = $request->validated();

        return $this->json($this->read->candidates(null, trim($input['search'] ?? ''), (int) ($input['page'] ?? 1)));
    }

    public function candidates(TeamCandidateRequest $request): JsonResponse
    {
        $input = $request->validated();
        $exact = TeamWorkspaceAccess::scopedRequest($request) || ! $this->access->global($request->actor(), TeamAccess::MEMBERS);

        return $this->json($this->read->candidates($request->team(), trim($input['search'] ?? ''), (int) ($input['page'] ?? 1), $exact));
    }

    public function roleOptions(TeamRoleOptionsRequest $request): JsonResponse
    {
        $actor = $request->actor();
        $team = $request->team();
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        $input = $request->validated();
        $grantKeys = $this->access->capabilities($actor, $team, $workspace)['manage_members']
            ? $this->access->grantableRoleKeys($actor, $team, TeamAccess::MEMBERS, $workspace) : null;

        return $this->json($this->read->roleOptions($team, trim($input['search'] ?? ''), (int) ($input['page'] ?? 1), $grantKeys));
    }

    /** @param array<string,mixed> $data */
    private function json(array $data): JsonResponse
    {
        return response()->json($data)->header('Cache-Control', 'no-store, private');
    }
}
