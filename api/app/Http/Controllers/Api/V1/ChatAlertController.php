<?php

namespace App\Http\Controllers\Api\V1;

use App\Services\Chat\ChatAlertSummary;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ChatAlertController
{
    public function __invoke(Request $request, ChatAlertSummary $summary): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['team']) !== [], 422);
        $input = $request->validate(['team' => ['sometimes', 'required', 'uuid']]);

        return response()->json($summary->current($request, $input['team'] ?? null))->header('Cache-Control', 'no-store, private');
    }
}
