<?php

namespace App\News;

use App\Access\AdmissionAccess;
use App\Access\PermissionCatalog;
use App\Auth\PortalSession;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\Team;
use App\Services\Settings\RuntimeSettings;
use App\Settings\NewsSettings;
use App\Teams\TeamAccess;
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
        private readonly TeamAccess $teams,
        private readonly NewsFeatureEligibility $eligibility,
    ) {}

    public function authorize(Request $request, NewsMutation $action, int $expectedPolicyVersion): NewsWriteContext
    {
        throw_unless(DB::transactionLevel() > 0, LogicException::class);
        $mode = $this->installation->verifyMarker();
        $revision = $this->settings->revision(NewsSettings::group(), true)['version'];
        abort_unless($revision === $expectedPolicyVersion, 409, 'News policy changed. Reload current settings.');
        abort_unless($this->settings->read(NewsSettings::class)->enabled, 404);
        $actor = $this->admission->actor($request, manager: true, lock: true);
        $actor->unsetRelations();
        $ownTeam = TeamWorkspaceAccess::scopedRequest($request) ? (string) $request->route('team') : null;
        if ($ownTeam !== null) {
            abort_unless($mode === TeamsMode::TeamWorkspace, 404);
            $key = 'team.announcements.'.$action->value;
            $definitions = PermissionCatalog::availableTeam();
            abort_unless(isset($definitions[$key], $definitions['team.announcements.view'], $definitions['team.announcements.manage']), 403);
            $team = Team::query()->useWritePdo()->whereKey($ownTeam)->where('active', true)->firstOrFail();
            $scope = $this->teams->scoped($actor, $team);
            abort_unless($scope['member'] && $scope['admin']
                && array_diff(['team.announcements.view', 'team.announcements.manage', $key], $scope['permissions']) === [], 403);
        } else {
            $key = 'announcements.'.$action->value;
            $definitions = PermissionCatalog::availableGlobal();
            abort_unless(isset($definitions[$key], $definitions['announcements.view'], $definitions['announcements.manage']), 403);
            $grants = $this->portal->grantedCapabilities($actor);
            abort_unless(array_diff([PortalSession::ENTRY_PERMISSION, 'announcements.view', 'announcements.manage', $key], $grants) === [], 403);
        }
        if ($action !== NewsMutation::Manage) {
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
