<?php

namespace App\Http\Controllers\Api\V1;

use App\Models\User;
use App\Queries\Notifications\AccountNoticeQuery;
use App\Services\Auth\PortalSession;
use App\Services\Notifications\AccountNoticeReadState;
use App\Services\Notifications\Push\ForegroundNoticeDelivery;
use App\Services\Operations\OperationsExports;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

final class AccountNotificationController
{
    public function __construct(private readonly PortalSession $portal, private readonly AccountNoticeReadState $readState, private readonly AccountNoticeQuery $notices) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'filter' => ['sometimes', Rule::in(['all', 'unread'])],
            'cursor' => ['sometimes', 'nullable', 'uuid'],
        ]);

        return response()->json($this->notices->page($this->user(), $filters['filter'] ?? 'all', $filters['cursor'] ?? null));
    }

    public function foreground(ForegroundNoticeDelivery $delivery): JsonResponse
    {
        return response()->json(['items' => $delivery->recent($this->user())])->header('Cache-Control', 'no-store, private');
    }

    public function claimForeground(Request $request, string $id, ForegroundNoticeDelivery $delivery): JsonResponse
    {
        $item = $delivery->claimForeground($this->user(), $request->session()->getId(), $id);
        abort_unless($item !== null, 409);

        return response()->json($item)->header('Cache-Control', 'no-store, private');
    }

    public function download(Request $request, string $id, OperationsExports $exports): Response
    {
        return $exports->downloadFromNotice($this->user(), $request, $id)->response();
    }

    public function markRead(string $id): Response
    {
        $this->readState->markRead($this->user(), $id);

        return response()->noContent();
    }

    public function markAllRead(): Response
    {
        $this->readState->markAllRead($this->user());

        return response()->noContent();
    }

    private function user(): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);

        return $user;
    }
}
