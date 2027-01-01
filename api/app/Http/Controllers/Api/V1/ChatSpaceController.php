<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Chat\Spaces\AdmitChatSpaceParticipant;
use App\Actions\Chat\Spaces\ManageChatSpace;
use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Exceptions\Chat\ChatCryptoUnavailable;
use App\Services\Chat\Spaces\ChatSpaceDirectory;
use App\Services\Modules\Addons\AddonPolicy;
use App\Support\Chat\ChatScope;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Team-scoped metadata and admission. No message content or external delivery. */
final class ChatSpaceController
{
    public function __construct(private readonly AddonPolicy $policy, private readonly ChatSpaceDirectory $directory, private readonly ManageChatSpace $manage, private readonly AdmitChatSpaceParticipant $admit) {}

    public function index(Request $request, string $team): JsonResponse
    {
        return $this->listed($request, $team, false);
    }

    public function directory(Request $request, string $team): JsonResponse
    {
        return $this->listed($request, $team, true);
    }

    private function listed(Request $request, string $team, bool $discover): JsonResponse
    {
        $scope = $this->scope($team);
        $this->exact($request, []);

        return $this->respond(fn () => $this->directory->listing($request, $scope, $discover));
    }

    public function create(Request $request, string $team): JsonResponse
    {
        $scope = $this->scope($team);
        $this->exact($request, ['kind', 'name', 'visibility', 'policy_version']);
        $data = $request->validate(['kind' => ['required', 'in:channel,private_group'], 'name' => ['required', 'string', 'max:80'], 'visibility' => ['required', 'in:team,private'], 'policy_version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990']]);
        abort_if($data['kind'] === 'private_group' && $data['visibility'] !== 'private', 422);

        return $this->respond(fn () => $this->manage->create($request, $scope, ChatSpaceKind::from($data['kind']), $data['name'], $data['policy_version'], $data['visibility']), 201);
    }

    public function join(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $this->exact($request, ['roster_version', 'previous_epoch']);
        $data = $request->validate(['roster_version' => ['required', 'integer:strict', 'min:1', 'max:9007199254740990'], 'previous_epoch' => ['present', 'nullable', 'integer:strict', 'min:1', 'max:9007199254740990']]);

        return $this->respond(function () use ($request, $scope, $space, $data): array {
            $record = $this->admit->joinChannel($request, $scope, $space, $data['roster_version'], $data['previous_epoch']);

            return ['space_id' => $space, 'participant_id' => $record->participantId, 'epoch' => $record->window->epoch, 'roster_version' => $data['roster_version'] + 1];
        });
    }

    private function scope(string $team): ChatScope
    {
        $this->policy->requireEnabled(AddonKey::Chat);

        return ChatScope::forMode(TeamsMode::TeamWorkspace, $team);
    }

    /** @param list<string> $fields */
    private function exact(Request $request, array $fields): void
    {
        abort_if(array_diff(array_keys($request->all()), $fields) !== [], 422);
    }

    /** @param Closure(): array $operation */
    private function respond(Closure $operation, int $status = 200): JsonResponse
    {
        try {
            return response()->json($operation(), $status)->header('Cache-Control', 'no-store, private');
        } catch (ChatAdmissionDenied $error) {
            abort(match ($error->reason) {
                ChatAdmissionDenial::Unavailable, ChatAdmissionDenial::ScopeDenied => 404,
                ChatAdmissionDenial::ContinuityUnproven, ChatAdmissionDenial::StaleEpoch, ChatAdmissionDenial::ReadmissionNotNeeded => 409,
                ChatAdmissionDenial::InvalidWindow => 503,
            }, 'Chat admission unavailable.');
        } catch (ChatCryptoUnavailable) {
            abort(503, 'Chat key unavailable.');
        }
    }
}
