<?php

namespace App\News;

use App\Access\AdmissionAccess;
use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPolicy;
use App\Services\Settings\RuntimeSettings;
use App\Settings\NewsSettings;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use LogicException;

final class NewsRuntimeWriteGate implements NewsWriteGate
{
    public function __construct(
        private readonly RuntimeSettings $settings,
        private readonly InstallationProfile $installation,
        private readonly AdmissionAccess $admission,
        private readonly PortalSession $portal,
        private readonly AddonPolicy $addonPolicy,
        private readonly NewsCurrentEligibility $eligibility,
    ) {}

    public function authorize(Request $request, NewsMutation $action, int $expectedPolicyVersion): NewsWriteContext
    {
        return $this->authorizeCurrent($request, $action, $expectedPolicyVersion, freshProof: true);
    }

    public function reviewContext(Request $request, NewsMutation $action, int $expectedPolicyVersion): NewsWriteContext
    {
        return $this->authorizeCurrent($request, $action, $expectedPolicyVersion, freshProof: false);
    }

    private function authorizeCurrent(Request $request, NewsMutation $action, int $expectedPolicyVersion, bool $freshProof): NewsWriteContext
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $mode = $this->installation->verifyMarker();
        $revision = $this->settings->revision(NewsSettings::group(), true)['version'];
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
        if ($freshProof && $action !== NewsMutation::Manage) {
            $this->admission->freshProof($request);
        }

        return new NewsWriteContext($actor, $mode, $ownTeam);
    }

    public function assertScope(NewsWriteContext $context, NewsDraft $draft, NewsMutation $action): void
    {
        $this->eligibility->assertWriter($context, $draft, $action);
    }

    public function recipientUserIds(NewsWriteContext $context, NewsDraft $draft): Builder
    {
        return $this->eligibility->readerUserIds($context, $draft);
    }
}
