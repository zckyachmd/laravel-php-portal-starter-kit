<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatHistoryDenial;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Http\Requests\Api\V1\Chat\ChatHistoryRequest;
use App\Http\Requests\Api\V1\Chat\ChatMarkReadRequest;
use App\Http\Requests\Api\V1\Chat\ChatMessageMutationRequest;
use App\Http\Requests\Api\V1\Chat\ChatMessageSendRequest;
use App\Services\Chat\ChatReadMarker;
use App\Services\Chat\Spaces\ChatSpaceHistoryCursorCodec;
use App\Services\Chat\Spaces\ChatSpaceMessageReader;
use App\Services\Chat\Spaces\ChatSpaceMessageWriter;
use Closure;
use Illuminate\Http\JsonResponse;

final class ChatSpaceMessageController
{
    public function __construct(private readonly ChatSpaceMessageReader $reader, private readonly ChatSpaceMessageWriter $writer, private readonly ChatSpaceHistoryCursorCodec $cursors) {}

    public function index(ChatHistoryRequest $request, string $team, string $space): JsonResponse
    {
        $scope = $request->scope();
        $data = $request->validated();

        return $this->respond(function () use ($request, $scope, $space, $data): JsonResponse {
            $cursor = isset($data['cursor']) ? $this->cursors->decode($data['cursor']) : null;
            $page = $this->reader->read($request, $scope, ChatSpaceKind::from($data['kind']), $space, (int) $data['epoch'], $cursor, (int) ($data['limit'] ?? 25));

            return response()->json(['messages' => $page->messages(), 'next_cursor' => $page->nextCursor === null ? null : $this->cursors->encode($page->nextCursor)]);
        });
    }

    public function markRead(ChatMarkReadRequest $request, string $team, string $space): JsonResponse
    {
        $scope = $request->scope();
        $data = $request->validated();

        return $this->respond(fn (): JsonResponse => response()->json(['read_sequence' => app(ChatReadMarker::class)->space($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['epoch'], $data['message_id'], $data['sequence'])])->header('Cache-Control', 'no-store, private'));
    }

    public function store(ChatMessageSendRequest $request, string $team, string $space): JsonResponse
    {
        $scope = $request->scope();
        $data = $request->validated();

        return $this->respond(function () use ($request, $scope, $space, $data): JsonResponse {
            $receipt = $this->writer->send($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['epoch'], $data['operation_id'], $data['body']);

            return response()->json(['message_id' => $receipt->messageId, 'sequence' => $receipt->sequence, 'replayed' => $receipt->replayed], $receipt->replayed ? 200 : 201);
        });
    }

    public function update(ChatMessageMutationRequest $request, string $team, string $space, string $message): JsonResponse
    {
        return $this->mutate($request, $team, $space, $message, true);
    }

    public function destroy(ChatMessageMutationRequest $request, string $team, string $space, string $message): JsonResponse
    {
        return $this->mutate($request, $team, $space, $message, false);
    }

    private function mutate(ChatMessageMutationRequest $request, string $team, string $space, string $message, bool $edit): JsonResponse
    {
        $scope = $request->scope();
        $data = $request->validated();

        return $this->respond(function () use ($request, $scope, $space, $message, $data, $edit): JsonResponse {
            $receipt = $this->writer->mutate($request, $scope, ChatSpaceKind::from($data['kind']), $space, $message, $data['epoch'], $data['version'], $data['operation_id'], $edit ? $data['body'] : null);

            return response()->json(['message_id' => $receipt->messageId, 'result_version' => $receipt->resultVersion, 'result_state' => $receipt->resultState, 'replayed' => $receipt->replayed]);
        });
    }

    /** @param Closure(): JsonResponse $operation */
    private function respond(Closure $operation): JsonResponse
    {
        try {
            return $operation()->header('Cache-Control', 'no-store, private');
        } catch (ChatAdmissionDenied $denied) {
            abort(match ($denied->reason) {
                ChatAdmissionDenial::Unavailable, ChatAdmissionDenial::ScopeDenied => 404,
                ChatAdmissionDenial::ContinuityUnproven, ChatAdmissionDenial::StaleEpoch, ChatAdmissionDenial::ReadmissionNotNeeded => 409,
                ChatAdmissionDenial::InvalidWindow => 503,
            }, 'Chat admission unavailable.');
        } catch (ChatHistoryDenied $denied) {
            abort(match ($denied->reason) {
                ChatHistoryDenial::InvalidCursor, ChatHistoryDenial::InvalidPage => 422,
                ChatHistoryDenial::Unavailable, ChatHistoryDenial::InvalidRecord => 503,
            }, 'Chat history unavailable.');
        } catch (ChatMessageWriteDenied $denied) {
            abort(match ($denied->reason) {
                ChatMessageWriteDenial::InvalidInput => 422,
                ChatMessageWriteDenial::OperationConflict => 409,
                ChatMessageWriteDenial::RateLimited => 429,
                ChatMessageWriteDenial::ActionUnavailable => 403,
                ChatMessageWriteDenial::Unavailable, ChatMessageWriteDenial::SequenceUnavailable => 503,
            }, 'Chat message unavailable.');
        }
    }
}
