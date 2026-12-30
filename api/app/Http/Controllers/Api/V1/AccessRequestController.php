<?php

namespace App\Http\Controllers\Api\V1;

use App\Access\AccessRequestService;
use App\Actions\Admissions\MutateAccessRequest;
use App\Queries\Admissions\AccessRequestQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AccessRequestController
{
    public function __construct(private readonly AccessRequestService $requests, private readonly AccessRequestQuery $read, private readonly MutateAccessRequest $mutations) {}

    public function own(Request $request): JsonResponse
    {
        return response()->json($this->read->own($request));
    }

    public function targets(Request $request): JsonResponse
    {
        return response()->json($this->read->targets($request));
    }

    public function create(Request $request): JsonResponse
    {
        $input = $request->validate([
            'team_id' => ['nullable', 'uuid'], 'reason' => ['nullable', 'string', 'max:500'],
        ]);

        return response()->json($this->mutations->create($request, $input['team_id'] ?? null, $input['reason'] ?? null), 201);
    }

    public function cancel(Request $request, string $id): JsonResponse
    {
        $input = $request->validate(['version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990']]);

        return response()->json($this->mutations->cancel($request, $id, $input['version']));
    }

    public function appIndex(Request $request): JsonResponse
    {
        return $this->index($request, null);
    }

    public function teamIndex(Request $request, string $team): JsonResponse
    {
        return $this->index($request, $team);
    }

    public function appReview(Request $request, string $id): JsonResponse
    {
        return $this->review($request, $id, null);
    }

    public function teamReview(Request $request, string $team, string $id): JsonResponse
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

        return response()->json($this->requests->eligibleRoles($request, $team, $id, trim($input['search'] ?? '')));
    }

    private function index(Request $request, ?string $team): JsonResponse
    {
        $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:100000']]);

        return response()->json($this->read->listing($request, $team));
    }

    private function review(Request $request, string $id, ?string $team): JsonResponse
    {
        $input = $request->validate([
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'decision' => ['required', 'in:approve,reject'],
            'role_id' => ['required_if:decision,approve', 'prohibited_if:decision,reject', 'nullable', 'string', 'max:40'],
            'role_version' => ['required_if:decision,approve', 'prohibited_if:decision,reject', 'nullable', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'reason' => ['required_if:decision,reject', 'nullable', 'string', 'max:500'],
        ]);

        return response()->json($this->mutations->review($request, $team, $id, $input['version'], $input['decision'] === 'approve', $input['role_id'] ?? null, $input['role_version'] ?? null, $input['reason'] ?? null));
    }
}
