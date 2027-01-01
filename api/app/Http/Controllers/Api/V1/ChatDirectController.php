<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatHistoryDenial;
use App\Enums\Chat\ChatMessageWriteDenial;
use App\Enums\Installation\TeamsMode;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Exceptions\Chat\ChatHistoryDenied;
use App\Exceptions\Chat\ChatMessageWriteDenied;
use App\Http\Requests\Api\V1\Chat\ChatDirectDirectoryRequest;
use App\Http\Requests\Api\V1\Chat\ChatHistoryRequest;
use App\Http\Requests\Api\V1\Chat\ChatMarkReadRequest;
use App\Http\Requests\Api\V1\Chat\ChatMessageMutationRequest;
use App\Http\Requests\Api\V1\Chat\ChatMessageSendRequest;
use App\Http\Requests\Api\V1\Chat\ChatReadmissionRequest;
use App\Queries\Chat\ChatDirectHistoryStore;
use App\Services\Chat\ChatReadMarker;
use App\Services\Chat\ChatRequestScope;
use App\Services\Chat\Direct\ChatDirectConversationCreator;
use App\Services\Chat\Direct\ChatDirectDirectory;
use App\Services\Chat\Direct\ChatDirectMessageMutator;
use App\Services\Chat\Direct\ChatDirectMessageReader;
use App\Services\Chat\Direct\ChatDirectMessageWriter;
use App\Services\Chat\Direct\ChatHistoryCursorCodec;
use App\Services\Chat\DirectTypingService;
use App\Support\Chat\ChatScope;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Session-scoped direct-only HTTP projection. No oversight, channel or external delivery. */
final class ChatDirectController
{
    public function __construct(private readonly ChatRequestScope $requestScope, private readonly ChatHistoryCursorCodec $cursors) {}

    public function indexApp(ChatDirectDirectoryRequest $request, ChatDirectDirectory $directory): JsonResponse
    {
        return $this->directory($request, $request->scope(), false, $directory);
    }

    public function indexTeam(ChatDirectDirectoryRequest $request, string $team, ChatDirectDirectory $directory): JsonResponse
    {
        return $this->directory($request, $request->scope(), false, $directory);
    }

    public function recipientsApp(ChatDirectDirectoryRequest $request, ChatDirectDirectory $directory): JsonResponse
    {
        return $this->directory($request, $request->scope(), true, $directory);
    }

    public function recipientsTeam(ChatDirectDirectoryRequest $request, string $team, ChatDirectDirectory $directory): JsonResponse
    {
        return $this->directory($request, $request->scope(), true, $directory);
    }

    public function readmitApp(ChatReadmissionRequest $request, string $conversation, ChatDirectDirectory $directory): JsonResponse
    {
        return $this->readmission($request, $request->scope(), $conversation, $directory);
    }

    public function readmitTeam(ChatReadmissionRequest $request, string $team, string $conversation, ChatDirectDirectory $directory): JsonResponse
    {
        return $this->readmission($request, $request->scope(), $conversation, $directory);
    }

    public function createApp(Request $request, ChatDirectConversationCreator $creator): JsonResponse
    {
        return $this->create($request, $this->requestScope->direct(null), $creator);
    }

    public function createTeam(Request $request, string $team, ChatDirectConversationCreator $creator): JsonResponse
    {
        return $this->create($request, $this->requestScope->direct($team), $creator);
    }

    public function readApp(ChatHistoryRequest $request, string $conversation): JsonResponse
    {
        return $this->read($request, $request->scope(), $conversation);
    }

    public function readTeam(ChatHistoryRequest $request, string $team, string $conversation): JsonResponse
    {
        return $this->read($request, $request->scope(), $conversation);
    }

    public function markReadApp(ChatMarkReadRequest $request, string $conversation, ChatReadMarker $marker): JsonResponse
    {
        return $this->markRead($request, $request->scope(), $conversation, $marker);
    }

    public function markReadTeam(ChatMarkReadRequest $request, string $team, string $conversation, ChatReadMarker $marker): JsonResponse
    {
        return $this->markRead($request, $request->scope(), $conversation, $marker);
    }

    private function markRead(ChatMarkReadRequest $request, ChatScope $scope, string $conversation, ChatReadMarker $marker): JsonResponse
    {
        $data = $request->validated();

        return $this->respond(fn (): JsonResponse => response()->json(['read_sequence' => $marker->direct($request, $scope, $conversation, $data['epoch'], $data['message_id'], $data['sequence'])])->header('Cache-Control', 'no-store, private'));
    }

    public function sendApp(ChatMessageSendRequest $request, string $conversation): JsonResponse
    {
        return $this->send($request, $request->scope(), $conversation);
    }

    public function sendTeam(ChatMessageSendRequest $request, string $team, string $conversation): JsonResponse
    {
        return $this->send($request, $request->scope(), $conversation);
    }

    public function editApp(ChatMessageMutationRequest $request, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $request->scope(), $conversation, $message, edit: true);
    }

    public function editTeam(ChatMessageMutationRequest $request, string $team, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $request->scope(), $conversation, $message, edit: true);
    }

    public function deleteApp(ChatMessageMutationRequest $request, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $request->scope(), $conversation, $message, edit: false);
    }

    public function deleteTeam(ChatMessageMutationRequest $request, string $team, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $request->scope(), $conversation, $message, edit: false);
    }

    public function typingApp(Request $request, string $conversation, DirectTypingService $typing): JsonResponse
    {
        return $this->typing($request, $this->requestScope->direct(null), $conversation, $typing);
    }

    public function typingTeam(Request $request, string $team, string $conversation, DirectTypingService $typing): JsonResponse
    {
        return $this->typing($request, $this->requestScope->direct($team), $conversation, $typing);
    }

    private function typing(Request $request, ChatScope $scope, string $conversation, DirectTypingService $typing): JsonResponse
    {
        $write = $request->isMethod('POST');
        abort_if(array_diff(array_keys($request->all()), $write ? ['epoch', 'client_id', 'active'] : ['epoch']) !== [], 422);
        $data = $request->validate([
            'epoch' => ['required', $write ? 'integer:strict' : 'integer', 'min:1', 'max:9007199254740990'],
            ...($write ? ['client_id' => ['required', 'uuid'], 'active' => ['required', 'boolean:strict']] : []),
        ]);

        return $this->respond(function () use ($typing, $request, $scope, $conversation, $data, $write): JsonResponse {
            if ($write) {
                $typing->write($request, $scope, $conversation, $data['epoch'], $data['client_id'], $data['active']);

                return response()->json(null, 204)->header('Cache-Control', 'no-store, private');
            }

            return response()->json($typing->read($request, $scope, $conversation, (int) $data['epoch']))->header('Cache-Control', 'no-store, private');
        });
    }

    private function directory(ChatDirectDirectoryRequest $request, ChatScope $scope, bool $recipients, ChatDirectDirectory $directory): JsonResponse
    {
        $data = $request->validated();

        return $this->respond(fn (): JsonResponse => response()->json($recipients
            ? $directory->recipients($request, $scope, $data['search'] ?? '', (int) ($data['page'] ?? 1))
            : $directory->index($request, $scope, $data['search'] ?? '', (int) ($data['page'] ?? 1), $data['focus'] ?? null)));
    }

    private function readmission(ChatReadmissionRequest $request, ChatScope $scope, string $conversation, ChatDirectDirectory $directory): JsonResponse
    {
        $data = $request->validated();

        return $this->respond(function () use ($directory, $request, $scope, $conversation, $data): JsonResponse {
            $record = $directory->readmit($request, $scope, $conversation, $data['epoch']);

            return response()->json(['conversation_id' => $conversation, 'participant_id' => $record->participantId, 'epoch' => $record->window->epoch]);
        });
    }

    private function create(Request $request, ChatScope $scope, ChatDirectConversationCreator $creator): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['peer_identity']) !== [], 422);
        $data = $request->validate([
            'peer_identity' => ['required', 'string', $scope->mode === TeamsMode::TeamWorkspace ? 'uuid' : 'uuid:7'],
        ]);

        return $this->respond(function () use ($creator, $request, $scope, $data): JsonResponse {
            $result = $creator->create($request, $scope, $data['peer_identity']);

            return response()->json(['conversation_id' => $result->conversationId, 'participant_id' => $result->participantId, 'epoch' => $result->epoch, 'created' => $result->created], $result->created ? 201 : 200);
        });
    }

    // History and message stores resolve ChatKeyRing, which can fail while the
    // add-on is unavailable. Resolve them only after scope and input checks,
    // inside respond() so the existing error mapping still applies.
    private function read(ChatHistoryRequest $request, ChatScope $scope, string $conversation): JsonResponse
    {
        $data = $request->validated();

        return $this->respond(function () use ($request, $scope, $conversation, $data): JsonResponse {
            $cursor = isset($data['cursor']) ? $this->cursors->decode($data['cursor']) : null;
            $page = app(ChatDirectMessageReader::class)->read($request, $scope, $conversation, (int) $data['epoch'], $cursor, (int) ($data['limit'] ?? ChatDirectHistoryStore::MAX_PAGE_SIZE));

            return response()->json(['messages' => $page->messages(), 'next_cursor' => $page->nextCursor === null ? null : $this->cursors->encode($page->nextCursor)]);
        });
    }

    private function send(ChatMessageSendRequest $request, ChatScope $scope, string $conversation): JsonResponse
    {
        $data = $request->validated();

        return $this->respond(function () use ($request, $scope, $conversation, $data): JsonResponse {
            $result = app(ChatDirectMessageWriter::class)->send($request, $scope, $conversation, $data['epoch'], $data['operation_id'], $data['body']);

            return response()->json(['message_id' => $result->messageId, 'sequence' => $result->sequence, 'replayed' => $result->replayed], $result->replayed ? 200 : 201);
        });
    }

    private function mutate(ChatMessageMutationRequest $request, ChatScope $scope, string $conversation, string $message, bool $edit): JsonResponse
    {
        $data = $request->validated();

        return $this->respond(function () use ($request, $scope, $conversation, $message, $edit, $data): JsonResponse {
            $mutator = app(ChatDirectMessageMutator::class);
            $result = $edit
                ? $mutator->edit($request, $scope, $conversation, $message, $data['epoch'], $data['version'], $data['operation_id'], $data['body'])
                : $mutator->delete($request, $scope, $conversation, $message, $data['epoch'], $data['version'], $data['operation_id']);

            return response()->json(['message_id' => $result->messageId, 'result_version' => $result->resultVersion, 'result_state' => $result->resultState, 'replayed' => $result->replayed]);
        });
    }

    /** @param Closure(): JsonResponse $operation */
    private function respond(Closure $operation): JsonResponse
    {
        try {
            return $operation();
        } catch (ChatAdmissionDenied $error) {
            abort(match ($error->reason) {
                ChatAdmissionDenial::Unavailable, ChatAdmissionDenial::ScopeDenied => 404,
                ChatAdmissionDenial::ContinuityUnproven, ChatAdmissionDenial::StaleEpoch, ChatAdmissionDenial::ReadmissionNotNeeded => 409,
                ChatAdmissionDenial::InvalidWindow => 503,
            }, 'Chat admission unavailable.');
        } catch (ChatHistoryDenied $error) {
            abort(match ($error->reason) {
                ChatHistoryDenial::InvalidCursor, ChatHistoryDenial::InvalidPage => 422,
                ChatHistoryDenial::Unavailable, ChatHistoryDenial::InvalidRecord => 503,
            }, 'Chat history unavailable.');
        } catch (ChatMessageWriteDenied $error) {
            abort(match ($error->reason) {
                ChatMessageWriteDenial::InvalidInput => 422,
                ChatMessageWriteDenial::OperationConflict => 409,
                ChatMessageWriteDenial::RateLimited => 429,
                ChatMessageWriteDenial::ActionUnavailable => 403,
                ChatMessageWriteDenial::Unavailable, ChatMessageWriteDenial::SequenceUnavailable => 503,
            }, 'Chat message unavailable.');
        } catch (ChatCryptoUnavailable) {
            abort(503, 'Chat key unavailable.');
        }
    }
}
