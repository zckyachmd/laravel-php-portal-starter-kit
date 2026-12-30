<?php

namespace App\Http\Controllers\Api\V1;

use App\Auth\PortalSession;
use App\Inbox\AccountInbox;
use App\Models\User;
use App\Services\Operations\OperationsExports;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

final class AccountNotificationController
{
    public function __construct(private readonly PortalSession $portal, private readonly AccountInbox $inbox) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'filter' => ['sometimes', Rule::in(['all', 'unread'])],
            'cursor' => ['sometimes', 'nullable', 'uuid'],
        ]);

        return response()->json($this->inbox->page($this->user(), $filters['filter'] ?? 'all', $filters['cursor'] ?? null));
    }

    public function download(Request $request, string $id, OperationsExports $exports): Response
    {
        $csv = $exports->downloadFromNotice($this->user(), $request, $id);

        return response($csv, 200, ['Content-Type' => 'text/csv; charset=UTF-8', 'Content-Disposition' => 'attachment; filename="operations-export.csv"', 'Cache-Control' => 'no-store, private', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function markRead(string $id): Response
    {
        $this->inbox->markRead($this->user(), $id);

        return response()->noContent();
    }

    public function markAllRead(): Response
    {
        $this->inbox->markAllRead($this->user());

        return response()->noContent();
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }
}
