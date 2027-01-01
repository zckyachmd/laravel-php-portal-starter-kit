<?php

namespace App\Http\Controllers\Api\V1;

use App\Models\Team;
use App\Queries\Teams\TeamReadModel;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class TeamHistoryController
{
    public function __construct(
        private readonly TeamAccess $access,
        private readonly TeamReadModel $read,
    ) {}

    public function activity(Request $request, string $team): JsonResponse
    {
        return $this->history($request, $team, false);
    }

    public function audit(Request $request, string $team): JsonResponse
    {
        return $this->history($request, $team, true);
    }

    private function history(Request $request, string $team, bool $audit): JsonResponse
    {
        $actor = $this->access->actor($request);
        $workspace = TeamWorkspaceAccess::scopedRequest($request);
        abort_unless($workspace || $this->access->global($actor, $audit ? TeamAccess::AUDIT : TeamAccess::ACTIVITY), 403);
        $record = Team::query()->useWritePdo()->whereKey($team)->firstOrFail();
        $this->access->authorize($actor, $record, $audit ? 'view_audit' : 'view_activity', $workspace);

        return response()->json($this->read->history($record, $audit, $this->page($request)))->header('Cache-Control', 'no-store, private');
    }

    private function page(Request $request): int
    {
        return (int) ($request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:10000']])['page'] ?? 1);
    }
}
