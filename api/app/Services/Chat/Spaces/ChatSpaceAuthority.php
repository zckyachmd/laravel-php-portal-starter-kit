<?php

namespace App\Services\Chat\Spaces;

use App\Enums\Chat\ChatAdmissionDenial;
use App\Enums\Chat\Spaces\ChatSpaceCapability;
use App\Enums\Chat\Spaces\ChatSpaceKind;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Exceptions\Chat\ChatAdmissionDenied;
use App\Models\User;
use App\Services\Auth\PortalSession;
use App\Services\Chat\Admission\ChatScopedPermissions;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Settings\ChatSettings;
use App\Settings\ChatSpacesSettings;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use App\Support\Chat\ChatScope;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use LogicException;
use Throwable;

/** Reserved capabilities must actually be registered AND granted before this service can admit anyone. */
final class ChatSpaceAuthority
{
    public function __construct(private readonly InstallationProfile $installation, private readonly RuntimeSettings $runtime, private readonly AddonPolicy $addons, private readonly PortalSession $session, private readonly ChatScopedPermissions $permissions, private readonly ChatKeySource $keys) {}

    /** Current admitted session only; caller must hold AccessMutationLock. */
    public function actorLocked(Request $request, ChatScope $scope, ChatSpaceKind $kind, ChatSpaceCapability $capability): ChatParticipantIdentity
    {
        $this->policyLocked($scope, $kind);
        $current = $this->session->user();
        $actor = $current === null ? null : User::query()->useWritePdo()->lockForUpdate()->find($current->getKey());
        if ($actor === null || ! $actor->isActive() || ! $actor->hasVerifiedEmail()) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $state = $this->session->stateForUser($request, $actor);
        $required = ChatSpacePermissionCatalog::required($scope->mode, $kind, $capability);
        if ($scope->mode === TeamsMode::SingleWorkspace) {
            if ($state !== 'authenticated' || ! $this->permissions->application($actor, $required)) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }

            return new ChatParticipantIdentity($scope, (string) $actor->getKey());
        }
        if (! in_array($state, ['authenticated', 'team_workspace'], true) || $scope->teamId === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }
        $membership = $this->permissions->membership($actor, $scope->teamId, $required);
        if ($membership === null) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return new ChatParticipantIdentity($scope, $membership);
    }

    /** Durable recipient/inviter current eligibility, not a session, membership grant or content projection. */
    public function peerLocked(ChatParticipantIdentity $identity, ChatSpaceKind $kind, ChatSpaceCapability $capability): User
    {
        $scope = $identity->scope;
        $this->policyLocked($scope, $kind);
        $required = ChatSpacePermissionCatalog::required($scope->mode, $kind, $capability);
        if ($scope->mode === TeamsMode::SingleWorkspace) {
            $user = User::query()->useWritePdo()->lockForUpdate()->find($identity->id);
            $eligible = $user instanceof User && $this->permissions->application($user, $required);
        } else {
            $membership = TeamWorkspaceAccess::activeMemberships()->where('membership.id', $identity->id)->where('membership.team_id', $scope->teamId)->first(['membership.user_id']);
            $user = $membership === null ? null : User::query()->useWritePdo()->lockForUpdate()->find($membership->user_id);
            $eligible = $user instanceof User && $scope->teamId !== null && $this->permissions->membership($user, $scope->teamId, $required) === $identity->id;
        }
        if (! $eligible) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
        }

        return $user;
    }

    public function participantLimitLocked(ChatScope $scope, ChatSpaceKind $kind): int
    {
        $this->policyLocked($scope, $kind);
        $count = $this->runtime->read(ChatSettings::class)->channel_max_participants;
        if ($count < 2 || $count > 250) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }

        return $count;
    }

    public function requirePolicyVersionLocked(ChatScope $scope, ChatSpaceKind $kind, int $expectedVersion): void
    {
        $this->policyLocked($scope, $kind);
        if ($this->runtime->revision('chat', true)['version'] !== $expectedVersion) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::StaleEpoch);
        }
    }

    public function creationLimitLocked(ChatScope $scope, ChatSpaceKind $kind): int
    {
        $this->policyLocked($scope, $kind);
        $limit = $kind === ChatSpaceKind::Channel ? $this->runtime->read(ChatSettings::class)->team_max_channels : $this->runtime->read(ChatSpacesSettings::class)->max_private_groups;
        if ($limit < 1 || $limit > 100) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }

        return $limit;
    }

    public function invitationDaysLocked(ChatScope $scope, ChatSpaceKind $kind = ChatSpaceKind::PrivateGroup): int
    {
        $this->policyLocked($scope, $kind);

        return $this->runtime->read(ChatSpacesSettings::class)->invitation_expiry_days;
    }

    private function policyLocked(ChatScope $scope, ChatSpaceKind $kind): void
    {
        if (DB::transactionLevel() < 1) {
            throw new LogicException('Chat space admission requires a transaction.');
        }
        try {
            if ($this->installation->verifyMarker() !== $scope->mode || $scope->mode !== TeamsMode::TeamWorkspace) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $this->runtime->revision('chat', true);
            $this->addons->requireEnabled(AddonKey::Chat);
            $settings = $this->runtime->read(ChatSpacesSettings::class);
            $enabled = $kind === ChatSpaceKind::Channel ? $this->runtime->read(ChatSettings::class)->team_channels_enabled : $settings->private_groups_enabled;
            if (! $enabled || $this->keys->ring() === null || $settings->max_private_groups < 1 || $settings->max_private_groups > 50 || $settings->invitation_expiry_days < 1 || $settings->invitation_expiry_days > 30) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
            }
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
    }
}
