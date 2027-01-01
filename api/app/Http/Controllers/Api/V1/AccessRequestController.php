<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Admissions\MutateAccessRequest;
use App\Http\Requests\Api\V1\Admissions\AccessRequestIndexRequest;
use App\Http\Requests\Api\V1\Admissions\CreateAccessRequest;
use App\Http\Requests\Api\V1\Admissions\ReviewAccessRequest;
use App\Queries\Admissions\AccessRequestQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AccessRequestController
{
    public function __construct(private readonly AccessRequestQuery $read, private readonly MutateAccessRequest $mutations) {}

    public function own(Request $request): JsonResponse
    {
        return response()->json($this->read->own($request));
    }

    public function targets(Request $request): JsonResponse
    {
        return response()->json($this->read->targets($request));
    }

    public function create(CreateAccessRequest $request): JsonResponse
    {
        $input = $request->validated();

        return response()->json($this->mutations->create($request, $input['team_id'] ?? null, $input['reason'] ?? null), 201);
    }

    public function cancel(Request $request, string $id): JsonResponse
    {
        $input = $request->validate(['version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990']]);

        return response()->json($this->mutations->cancel($request, $id, $input['version']));
    }

    public function appIndex(AccessRequestIndexRequest $request): JsonResponse
    {
        return $this->index($request, null);
    }

    public function teamIndex(AccessRequestIndexRequest $request, string $team): JsonResponse
    {
        return $this->index($request, $team);
    }

    public function appReview(ReviewAccessRequest $request, string $id): JsonResponse
    {
        return $this->review($request, $id, null);
    }

    public function teamReview(ReviewAccessRequest $request, string $team, string $id): JsonResponse
    {
        return $this->review($request, $id, $team);
    }

    public function appRoles(Request $request, string $id): JsonResponse
    {
        return $this->roles($request, $id, null);
    }

    public function teamRoles(Request $request, string $team, string $id): JsonResponse
    {
        return $this->roles($request, $id, $team);
    }

    private function roles(Request $request, string $id, ?string $team): JsonResponse
    {
        $input = $request->validate(['search' => ['sometimes', 'nullable', 'string', 'max:100']]);

        return response()->json($this->read->eligibleRoles($request, $team, $id, trim($input['search'] ?? '')));
    }

    private function index(AccessRequestIndexRequest $request, ?string $team): JsonResponse
    {
        return response()->json($this->read->listing($request, $team));
    }

    private function review(ReviewAccessRequest $request, string $id, ?string $team): JsonResponse
    {
        $input = $request->validated();

        return response()->json($this->mutations->review($request, $team, $id, $input['version'], $input['decision'] === 'approve', $input['role_id'] ?? null, $input['role_version'] ?? null, $input['reason'] ?? null));
    }
}
