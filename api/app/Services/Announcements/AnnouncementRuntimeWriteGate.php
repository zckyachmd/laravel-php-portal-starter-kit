<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementMutation;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Services\Access\AdmissionAccess;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Settings\AnnouncementSettings;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use LogicException;

final class AnnouncementRuntimeWriteGate implements AnnouncementWriteGate
{
    public function __construct(
        private readonly RuntimeSettings $settings,
        private readonly InstallationProfile $installation,
        private readonly AdmissionAccess $admission,
        private readonly PortalSession $portal,
        private readonly AddonPolicy $addonPolicy,
        private readonly AnnouncementCurrentEligibility $eligibility,
    ) {}

    public function authorize(Request $request, AnnouncementMutation $action, int $expectedPolicyVersion): AnnouncementWriteContext
    {
        return $this->authorizeCurrent($request, $action, $expectedPolicyVersion, freshProof: true);
    }

    public function reviewContext(Request $request, AnnouncementMutation $action, int $expectedPolicyVersion): AnnouncementWriteContext
    {
        return $this->authorizeCurrent($request, $action, $expectedPolicyVersion, freshProof: false);
    }

    private function authorizeCurrent(Request $request, AnnouncementMutation $action, int $expectedPolicyVersion, bool $freshProof): AnnouncementWriteContext
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $mode = $this->installation->verifyMarker();
        $revision = $this->settings->revision(AnnouncementSettings::group(), true)['version'];
        abort_unless($revision === $expectedPolicyVersion, 409, 'Announcement policy changed. Reload current settings.');
        $this->addonPolicy->requireEnabled(AddonKey::News);
        $actor = $this->admission->actor($request, manager: true, lock: true);
        $actor->unsetRelations();
        $ownTeam = TeamWorkspaceAccess::scopedRequest($request) ? (string) $request->route('team') : null;
        if ($ownTeam !== null) {
            abort_unless($mode === TeamsMode::TeamWorkspace, 404);
            $key = 'team.announcements.'.$action->value;
            $scoped = $this->eligibility->teamActorPermissions($actor, $ownTeam, adminRequired: true);
            abort_unless(array_diff(['team.announcements.view', 'team.announcements.manage', $key], $scoped) === [], 403);
        } else {
            $key = 'announcements.'.$action->value;
            $grants = $this->portal->grantedCapabilities($actor);
            abort_unless(array_diff([PortalSession::ENTRY_PERMISSION, 'announcements.view', 'announcements.manage', $key], $grants) === [], 403);
        }
        if ($freshProof && $action !== AnnouncementMutation::Manage) {
            $this->admission->freshProof($request);
        }

        return new AnnouncementWriteContext($actor, $mode, $ownTeam);
    }

    public function assertScope(AnnouncementWriteContext $context, AnnouncementDraft $draft, AnnouncementMutation $action): void
    {
        $this->eligibility->assertWriter($context, $draft, $action);
    }

    public function recipientUserIds(AnnouncementWriteContext $context, AnnouncementDraft $draft): Builder
    {
        return $this->eligibility->readerUserIds($context, $draft);
    }
}
