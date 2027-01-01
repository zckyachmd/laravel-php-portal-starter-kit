<?php

namespace App\Services\Chat\Direct;

use App\Enums\Chat\ChatConversationKind;
use App\Enums\Chat\ChatHistoryDenial;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Queries\Chat\ChatDirectHistoryStore;
use App\Services\Access\AccessMutationLock;
use App\Services\Chat\Admission\ChatCurrentAuthority;
use App\Support\Chat\ChatScope;
use App\Support\Chat\Messaging\ChatHistoryCursor;
use App\Support\Chat\Messaging\ChatHistoryPage;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Bounded participant reader; action hints never replace mutation authorization. */
final class ChatDirectMessageReader
{
    public function __construct(private readonly ChatCurrentAuthority $authority, private readonly ChatDirectHistoryStore $store, private readonly ChatHistoryActionScope $actions) {}

    public function read(Request $request, ChatScope $scope, string $conversationId, int $expectedEpoch, ?ChatHistoryCursor $cursor = null, int $pageSize = ChatDirectHistoryStore::MAX_PAGE_SIZE): ChatHistoryPage
    {
        try {
            return DB::transaction(function () use ($request, $scope, $conversationId, $expectedEpoch, $cursor, $pageSize): ChatHistoryPage {
                AccessMutationLock::acquire();
                $viewer = $this->authority->requireLocked($request, $scope, ChatConversationKind::Direct);

                return $this->store->readLocked($viewer, $conversationId, $expectedEpoch, $cursor, $pageSize, $this->actions->currentLocked($request, $viewer, $conversationId, $expectedEpoch));
            });
        } catch (ChatAdmissionDenied|ChatHistoryDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatHistoryDenied(ChatHistoryDenial::Unavailable);
        }
    }
}
