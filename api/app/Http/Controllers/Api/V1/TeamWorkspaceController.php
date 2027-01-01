<?php

namespace App\Http\Controllers\Api\V1;

use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class TeamWorkspaceController
{
    public function __construct(private readonly TeamWorkspaceAccess $workspace) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json(['teams' => $this->workspace->memberships($this->workspace->actor($request))]);
    }
}
