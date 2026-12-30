<?php

namespace App\Chat\Admission;

use App\Access\AppAdminInvariant;
use App\Access\PermissionCatalog;
use App\Auth\PortalSession;
use App\Chat\ChatConversationKind;
use App\Chat\ChatScope;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use App\Teams\TeamAccess;
use App\Teams\TeamWorkspaceAccess;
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
        private readonly TeamWorkspaceAccess $workspace,
        private readonly TeamAccess $teams,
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
            $policy = $this->settings->read(ChatSettings::class);
            $this->settings->revision('chat', true);
            if (! $policy->enabled || $policy->recipient_policy !== 'all_eligible'
                || ($kind === ChatConversationKind::Direct && ! $policy->dm_enabled)
                || ($kind === ChatConversationKind::Channel && ! $policy->team_channels_enabled)) {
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
                if ($state !== 'authenticated' || array_diff($permissions, array_keys(PermissionCatalog::availableGlobal())) !== []
                    || ! AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, ...$permissions])->where('users.id', $actor->getKey())->exists()) {
                    throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
                }

                return new ChatParticipantIdentity($scope, (string) $actor->getKey());
            }

            $permissions = $create ? ['team.chat.view', 'team.chat.send', 'team.chat.dm.create'] : ($send ? ['team.chat.view', 'team.chat.send'] : ['team.chat.view']);
            if (! in_array($state, ['authenticated', 'team_workspace'], true) || $scope->teamId === null
                || array_diff($permissions, array_keys(PermissionCatalog::availableTeam())) !== []
                || ! $this->workspace->eligible($actor, $scope->teamId)) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $team = Team::query()->useWritePdo()->find($scope->teamId);
            if ($team === null || ! $team->active) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $own = $this->teams->scoped($actor, $team);
            if (! $own['member'] || array_diff($permissions, $own['permissions']) !== []) {
                // Team admin and app-global delegation are never participant grants.
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }
            $membership = TeamWorkspaceAccess::activeMemberships()->where('membership.team_id', $scope->teamId)
                ->where('membership.user_id', $actor->getKey())->first(['membership.id']);
            if ($membership === null) {
                throw new ChatAdmissionDenied(ChatAdmissionDenial::ScopeDenied);
            }

            return new ChatParticipantIdentity($scope, (string) $membership->id);
        } catch (ChatAdmissionDenied $denied) {
            throw $denied;
        } catch (Throwable) {
            // Missing settings/schema, malformed projection or session failures never imply access.
            throw new ChatAdmissionDenied(ChatAdmissionDenial::Unavailable);
        }
    }
}
