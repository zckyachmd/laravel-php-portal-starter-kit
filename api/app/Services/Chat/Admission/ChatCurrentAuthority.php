<?php

namespace App\Services\Chat\Admission;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\ChatConversationKind;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use LogicException;
use Throwable;

/** Resolves present exact participant authority; historical continuity is separate. */
final class ChatCurrentAuthority
{
    public function __construct(
        private readonly InstallationProfile $profile,
        private readonly RuntimeSettings $settings,
        private readonly PortalSession $session,
        private readonly AddonPolicy $addons,
        private readonly ChatScopedPermissions $permissions,
    ) {}

    /** Must execute under the access mutation lock in a caller transaction. */
    public function requireLocked(Request $request, ChatScope $scope, ChatConversationKind $kind): ChatParticipantIdentity
    {
        return $this->requireCapabilityLocked($request, $scope, $kind, send: false);
    }

    public function requireSendLocked(Request $request, ChatScope $scope, ChatConversationKind $kind): ChatParticipantIdentity
    {
        return $this->requireCapabilityLocked($request, $scope, $kind, send: true);
    }

    public function requireDirectCreateLocked(Request $request, ChatScope $scope): ChatParticipantIdentity
    {
        return $this->requireCapabilityLocked($request, $scope, ChatConversationKind::Direct, send: true, create: true);
    }

    private function requireCapabilityLocked(Request $request, ChatScope $scope, ChatConversationKind $kind, bool $send, bool $create = false): ChatParticipantIdentity
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat admission requires a transaction.');
        }
        try {
            $mode = $this->profile->verifyMarker();
            if ($mode !== $scope->mode || ! $scope->permitsKind($kind)) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $this->settings->revision('chat', true);
            $this->addons->requireEnabled(AddonKey::Chat);
            $policy = $this->settings->read(ChatSettings::class);
            if ($kind !== ChatConversationKind::Direct || ! $policy->enabled || ! $policy->dm_enabled || $policy->recipient_policy !== 'all_eligible') {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
            }

            // Only the current authenticated session, refreshed from primary, can supply identity.
            $sessionUser = $this->session->user();
            $actor = $sessionUser === null ? null : User::query()->useWritePdo()->lockForUpdate()->find($sessionUser->getKey());
            if ($actor === null || ! $actor->isActive() || ! $actor->hasVerifiedEmail()) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $state = $this->session->stateForUser($request, $actor);
            if ($mode === TeamsMode::SingleWorkspace) {
                $permissions = $create ? ['chat.view', 'chat.send', 'chat.dm.create'] : ($send ? ['chat.view', 'chat.send'] : ['chat.view']);
                if ($state !== 'authenticated' || ! $this->permissions->application($actor, $permissions)) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }

                return new ChatParticipantIdentity($scope, (string) $actor->getKey());
            }

            $permissions = $create ? ['team.chat.view', 'team.chat.send', 'team.chat.dm.create'] : ($send ? ['team.chat.view', 'team.chat.send'] : ['team.chat.view']);
            if (! in_array($state, ['authenticated', 'team_workspace'], true) || $scope->teamId === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $membershipId = $this->permissions->membership($actor, $scope->teamId, $permissions);
            if ($membershipId === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }

            return new ChatParticipantIdentity($scope, $membershipId);
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            // Missing settings/schema, malformed projection or session failures never imply access.
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
    }
}
