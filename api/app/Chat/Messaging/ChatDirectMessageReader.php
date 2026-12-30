<?php

namespace App\Chat\Messaging;

use App\Access\AccessMutationLock;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\Admission\ChatCurrentAuthority;
use App\Chat\ChatConversationKind;
use App\Chat\ChatScope;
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
