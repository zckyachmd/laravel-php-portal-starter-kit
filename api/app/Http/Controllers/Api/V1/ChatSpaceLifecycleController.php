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
use App\Services\Chat\Spaces\ChatSpaceMembershipDirectory;
use App\Services\Chat\Spaces\SpaceTypingService;
use App\Services\Modules\Addons\AddonPolicy;
use App\Support\Chat\ChatScope;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ChatSpaceLifecycleController
{
    private const KIND = ['required', 'in:channel,private_group'];

    private const OPTIONAL_KIND = ['sometimes', 'in:channel,private_group'];

    private const COUNTER = ['required', 'integer:strict', 'min:1', 'max:9007199254740990'];

    private const QUERY_COUNTER = ['required', 'integer', 'min:1', 'max:9007199254740990'];

    private const PREVIOUS = ['present', 'nullable', 'integer:strict', 'min:1', 'max:9007199254740990'];

    public function __construct(private readonly AddonPolicy $policy, private readonly ManageChatSpace $manage, private readonly AdmitChatSpaceParticipant $admit, private readonly ChatSpaceMembershipDirectory $directory) {}

    public function members(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::KIND, 'epoch' => self::QUERY_COUNTER]);

        return $this->respond(fn () => $this->directory->members($request, $scope, ChatSpaceKind::from($data['kind']), $space, (int) $data['epoch']));
    }

    public function recipients(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::OPTIONAL_KIND, 'epoch' => self::QUERY_COUNTER, 'search' => ['sometimes', 'nullable', 'string', 'max:100'], 'page' => ['sometimes', 'integer', 'min:1', 'max:400']]);

        return $this->respond(fn () => $this->directory->recipients($request, $scope, $space, (int) $data['epoch'], $data['search'] ?? '', (int) ($data['page'] ?? 1), $this->invitationKind($data)));
    }

    public function incoming(Request $request, string $team): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::OPTIONAL_KIND]);

        return $this->respond(fn () => $this->directory->incoming($request, $scope, $this->invitationKind($data)));
    }

    public function typing(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $write = $request->isMethod('POST');
        $data = $this->validate($request, ['kind' => self::KIND, 'epoch' => $write ? self::COUNTER : self::QUERY_COUNTER,
            ...($write ? ['client_id' => ['required', 'uuid'], 'active' => ['required', 'boolean:strict']] : []),
        ]);
        $kind = ChatSpaceKind::from($data['kind']);

        return $this->respond(function () use ($request, $scope, $kind, $space, $data, $write): array {
            $typing = app(SpaceTypingService::class);
            if ($write) {
                $typing->write($request, $scope, $kind, $space, $data['epoch'], $data['client_id'], $data['active']);

                return [];
            }

            return $typing->read($request, $scope, $kind, $space, (int) $data['epoch']);
        }, $write ? 204 : 200);
    }

    public function readmit(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::KIND, 'roster_version' => self::COUNTER, 'previous_epoch' => self::COUNTER, 'confirmed' => ['required', 'accepted']]);
        abort_unless($data['confirmed'] === true, 422);

        return $this->respond(function () use ($request, $scope, $space, $data): array {
            $record = $this->admit->readmitPolicy($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['roster_version'], $data['previous_epoch']);

            return ['space_id' => $space, 'participant_id' => $record->participantId, 'epoch' => $record->window->epoch, 'roster_version' => $data['roster_version'] + 1];
        });
    }

    public function rename(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::KIND, 'roster_version' => self::COUNTER, 'epoch' => self::COUNTER, 'name' => ['required', 'string', 'max:80']]);

        return $this->respond(fn () => ['roster_version' => $this->manage->rename($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['roster_version'], $data['epoch'], $data['name'])]);
    }

    public function archive(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::KIND, 'roster_version' => self::COUNTER, 'epoch' => self::COUNTER]);

        return $this->respond(fn () => ['roster_version' => $this->manage->archive($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['roster_version'], $data['epoch'])]);
    }

    public function leave(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::KIND, 'roster_version' => self::COUNTER, 'epoch' => self::COUNTER]);

        return $this->respond(function () use ($request, $scope, $space, $data): array {
            $this->admit->leave($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['roster_version'], $data['epoch']);

            return ['roster_version' => $data['roster_version'] + 1];
        });
    }

    public function invite(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::OPTIONAL_KIND, 'roster_version' => self::COUNTER, 'epoch' => self::COUNTER, 'recipient_identity' => ['required', 'uuid'], 'previous_invite_revision' => self::PREVIOUS]);

        return $this->respond(fn () => $this->manage->invite($request, $scope, $space, $data['roster_version'], $data['epoch'], $data['recipient_identity'], $data['previous_invite_revision'], $this->invitationKind($data)), 201);
    }

    public function accept(Request $request, string $team, string $space, string $invitation): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::OPTIONAL_KIND, 'roster_version' => self::COUNTER, 'invite_revision' => self::COUNTER, 'previous_epoch' => self::PREVIOUS]);

        return $this->respond(function () use ($request, $scope, $space, $invitation, $data): array {
            $record = $this->admit->acceptGroupInvitation($request, $scope, $space, $data['roster_version'], $data['previous_epoch'], $invitation, $data['invite_revision'], $this->invitationKind($data));

            return ['space_id' => $space, 'participant_id' => $record->participantId, 'epoch' => $record->window->epoch, 'roster_version' => $data['roster_version'] + 1];
        });
    }

    public function decline(Request $request, string $team, string $space, string $invitation): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::OPTIONAL_KIND, 'roster_version' => self::COUNTER, 'invite_revision' => self::COUNTER]);

        return $this->respond(fn () => ['roster_version' => $this->manage->decline($request, $scope, $space, $data['roster_version'], $invitation, $data['invite_revision'], $this->invitationKind($data))]);
    }

    public function revoke(Request $request, string $team, string $space, string $invitation): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::OPTIONAL_KIND, 'roster_version' => self::COUNTER, 'epoch' => self::COUNTER, 'invite_revision' => self::COUNTER]);

        return $this->respond(fn () => ['roster_version' => $this->manage->revoke($request, $scope, $space, $data['roster_version'], $data['epoch'], $invitation, $data['invite_revision'], $this->invitationKind($data))]);
    }

    public function transfer(Request $request, string $team, string $space): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::KIND, 'roster_version' => self::COUNTER, 'epoch' => self::COUNTER, 'target_participant' => ['required', 'uuid'], 'target_epoch' => self::COUNTER]);

        return $this->respond(fn () => ['roster_version' => $this->manage->transfer($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['roster_version'], $data['epoch'], $data['target_participant'], $data['target_epoch'])]);
    }

    public function remove(Request $request, string $team, string $space, string $participant): JsonResponse
    {
        $scope = $this->scope($team);
        $data = $this->validate($request, ['kind' => self::KIND, 'roster_version' => self::COUNTER, 'epoch' => self::COUNTER, 'target_epoch' => self::COUNTER]);

        return $this->respond(fn () => ['roster_version' => $this->manage->removeMember($request, $scope, ChatSpaceKind::from($data['kind']), $space, $data['roster_version'], $data['epoch'], $participant, $data['target_epoch'])]);
    }

    private function invitationKind(array $data): ChatSpaceKind
    {
        return ChatSpaceKind::from($data['kind'] ?? ChatSpaceKind::PrivateGroup->value);
    }

    private function scope(string $team): ChatScope
    {
        $this->policy->requireEnabled(AddonKey::Chat);

        return ChatScope::forMode(TeamsMode::TeamWorkspace, $team);
    }

    private function validate(Request $request, array $rules): array
    {
        abort_if(array_diff(array_keys($request->all()), array_keys($rules)) !== [], 422);

        return $request->validate($rules);
    }

    /** @param Closure(): array $operation */
    private function respond(Closure $operation, int $status = 200): JsonResponse
    {
        try {
            return response()->json($operation(), $status)->header('Cache-Control', 'no-store, private');
        } catch (ChatAdmissionDenied $denied) {
            abort(match ($denied->reason) {
                ChatAdmissionDenial::Unavailable, ChatAdmissionDenial::ScopeDenied => 404,
                ChatAdmissionDenial::ContinuityUnproven, ChatAdmissionDenial::StaleEpoch, ChatAdmissionDenial::ReadmissionNotNeeded => 409,
                ChatAdmissionDenial::InvalidWindow => 503,
            }, 'Chat admission unavailable.');
        } catch (ChatCryptoUnavailable) {
            abort(503, 'Chat key unavailable.');
        }
    }
}
