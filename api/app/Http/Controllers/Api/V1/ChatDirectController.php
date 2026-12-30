<?php

namespace App\Http\Controllers\Api\V1;

use App\Chat\Admission\ChatAdmissionDenial;
use App\Chat\Admission\ChatAdmissionDenied;
use App\Chat\ChatScope;
use App\Chat\Crypto\ChatCryptoUnavailable;
use App\Chat\Messaging\ChatDirectConversationCreator;
use App\Chat\Messaging\ChatDirectDirectory;
use App\Chat\Messaging\ChatDirectHistoryStore;
use App\Chat\Messaging\ChatDirectMessageMutator;
use App\Chat\Messaging\ChatDirectMessageReader;
use App\Chat\Messaging\ChatDirectMessageWriter;
use App\Chat\Messaging\ChatHistoryCursorCodec;
use App\Chat\Messaging\ChatHistoryDenial;
use App\Chat\Messaging\ChatHistoryDenied;
use App\Chat\Messaging\ChatMessageWriteDenial;
use App\Chat\Messaging\ChatMessageWriteDenied;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPolicy;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Session-scoped direct-only HTTP projection. No oversight, channel or external delivery. */
final class ChatDirectController
{
    public function __construct(private readonly InstallationProfile $profile, private readonly AddonPolicy $policy, private readonly ChatHistoryCursorCodec $cursors) {}

    public function indexApp(Request $request): JsonResponse
    {
        return $this->directory($request, $this->scope(null), false);
    }

    public function indexTeam(Request $request, string $team): JsonResponse
    {
        return $this->directory($request, $this->scope($team), false);
    }

    public function recipientsApp(Request $request): JsonResponse
    {
        return $this->directory($request, $this->scope(null), true);
    }

    public function recipientsTeam(Request $request, string $team): JsonResponse
    {
        return $this->directory($request, $this->scope($team), true);
    }

    public function readmitApp(Request $request, string $conversation): JsonResponse
    {
        return $this->readmission($request, $this->scope(null), $conversation);
    }

    public function readmitTeam(Request $request, string $team, string $conversation): JsonResponse
    {
        return $this->readmission($request, $this->scope($team), $conversation);
    }

    public function createApp(Request $request): JsonResponse
    {
        return $this->create($request, $this->scope(null));
    }

    public function createTeam(Request $request, string $team): JsonResponse
    {
        return $this->create($request, $this->scope($team));
    }

    public function readApp(Request $request, string $conversation): JsonResponse
    {
        return $this->read($request, $this->scope(null), $conversation);
    }

    public function readTeam(Request $request, string $team, string $conversation): JsonResponse
    {
        return $this->read($request, $this->scope($team), $conversation);
    }

    public function sendApp(Request $request, string $conversation): JsonResponse
    {
        return $this->send($request, $this->scope(null), $conversation);
    }

    public function sendTeam(Request $request, string $team, string $conversation): JsonResponse
    {
        return $this->send($request, $this->scope($team), $conversation);
    }

    public function editApp(Request $request, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $this->scope(null), $conversation, $message, edit: true);
    }

    public function editTeam(Request $request, string $team, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $this->scope($team), $conversation, $message, edit: true);
    }

    public function deleteApp(Request $request, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $this->scope(null), $conversation, $message, edit: false);
    }

    public function deleteTeam(Request $request, string $team, string $conversation, string $message): JsonResponse
    {
        return $this->mutate($request, $this->scope($team), $conversation, $message, edit: false);
    }

    private function scope(?string $team): ChatScope
    {
        // Hide unregistered/OFF/unready add-on before validating requested IDs or reading data.
        $this->policy->requireEnabled(AddonKey::Chat);
        $mode = $this->profile->verifyMarker();
        abort_unless(($mode === TeamsMode::TeamWorkspace) === ($team !== null), 404);

        return ChatScope::forMode($mode, $team);
    }

    private function directory(Request $request, ChatScope $scope, bool $recipients): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), $recipients ? ['search', 'page'] : ['search', 'page', 'focus']) !== [], 422);
        $data = $request->validate([
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:400'],
            ...($recipients ? [] : ['focus' => ['sometimes', 'required', 'uuid']]),
        ]);
        $directory = app(ChatDirectDirectory::class);

        return $this->respond(fn (): JsonResponse => response()->json($recipients
            ? $directory->recipients($request, $scope, $data['search'] ?? '', (int) ($data['page'] ?? 1))
            : $directory->index($request, $scope, $data['search'] ?? '', (int) ($data['page'] ?? 1), $data['focus'] ?? null)));
    }

    private function readmission(Request $request, ChatScope $scope, string $conversation): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['epoch', 'confirmed']) !== [], 422);
        $data = $request->validate(['epoch' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'], 'confirmed' => ['required', 'accepted']]);

        return $this->respond(function () use ($request, $scope, $conversation, $data): JsonResponse {
            $record = app(ChatDirectDirectory::class)->readmit($request, $scope, $conversation, $data['epoch']);

            return response()->json(['conversation_id' => $conversation, 'participant_id' => $record->participantId, 'epoch' => $record->window->epoch]);
        });
    }

    private function create(Request $request, ChatScope $scope): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['peer_identity']) !== [], 422);
        $data = $request->validate([
            'peer_identity' => ['required', 'string', $scope->mode === TeamsMode::TeamWorkspace ? 'uuid' : 'regex:/\A[1-9][0-9]{0,18}\z/D'],
        ]);

        return $this->respond(function () use ($request, $scope, $data): JsonResponse {
            $result = app(ChatDirectConversationCreator::class)->create($request, $scope, $data['peer_identity']);

            return response()->json(['conversation_id' => $result->conversationId, 'participant_id' => $result->participantId, 'epoch' => $result->epoch, 'created' => $result->created], $result->created ? 201 : 200);
        });
    }

    private function read(Request $request, ChatScope $scope, string $conversation): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['epoch', 'limit', 'cursor']) !== [], 422);
        $data = $request->validate([
            'epoch' => ['required', 'integer', 'min:1', 'max:9007199254740990'],
            'limit' => ['sometimes', 'integer', 'min:1', 'max:'.ChatDirectHistoryStore::MAX_PAGE_SIZE],
            'cursor' => ['sometimes', 'required', 'string', 'max:2048'],
        ]);

        return $this->respond(function () use ($request, $scope, $conversation, $data): JsonResponse {
            $cursor = isset($data['cursor']) ? $this->cursors->decode($data['cursor']) : null;
            $page = app(ChatDirectMessageReader::class)->read($request, $scope, $conversation, (int) $data['epoch'], $cursor, (int) ($data['limit'] ?? ChatDirectHistoryStore::MAX_PAGE_SIZE));

            return response()->json(['messages' => $page->messages(), 'next_cursor' => $page->nextCursor === null ? null : $this->cursors->encode($page->nextCursor)]);
        });
    }

    private function send(Request $request, ChatScope $scope, string $conversation): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['epoch', 'operation_id', 'body']) !== [], 422);
        $data = $request->validate([
            'epoch' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'operation_id' => ['required', 'string', 'uuid'],
            'body' => ['required', 'string', 'max:8000'],
        ]);

        return $this->respond(function () use ($request, $scope, $conversation, $data): JsonResponse {
            $result = app(ChatDirectMessageWriter::class)->send($request, $scope, $conversation, $data['epoch'], $data['operation_id'], $data['body']);

            return response()->json(['message_id' => $result->messageId, 'sequence' => $result->sequence, 'replayed' => $result->replayed], $result->replayed ? 200 : 201);
        });
    }

    private function mutate(Request $request, ChatScope $scope, string $conversation, string $message, bool $edit): JsonResponse
    {
        $fields = $edit ? ['epoch', 'version', 'operation_id', 'body'] : ['epoch', 'version', 'operation_id'];
        abort_if(array_diff(array_keys($request->all()), $fields) !== [], 422);
        $data = $request->validate([
            'epoch' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'],
            'version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740989'],
            'operation_id' => ['required', 'string', 'uuid'],
            ...($edit ? ['body' => ['required', 'string', 'max:8000']] : []),
        ]);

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
