<?php

namespace App\News;

use App\Access\AppAdminInvariant;
use App\Inbox\AccountNoticeType;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPolicy;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Support\Facades\DB;
use Throwable;

final class NewsNoticeAccess
{
    public function __construct(
        private readonly AddonPolicy $policy,
        private readonly NewsCurrentEligibility $eligibility,
        private readonly InstallationProfile $installation,
    ) {}

    /** @return array{news_announcement_id:string,news_team_id:?string}|null */
    public function destination(User $user, string $noticeId): ?array
    {
        try {
            $this->policy->requireEnabled(AddonKey::News);
            if (! AppAdminInvariant::eligibleVerifiedAccounts()->where('users.id', $user->getKey())->exists()) {
                return null;
            }
            $row = DB::table('portal_news_notice_sources as source')->useWritePdo()
                ->join('account_notices as notice', 'notice.id', '=', 'source.notice_id')
                ->join('portal_announcements as announcement', function ($join): void {
                    $join->on('announcement.id', '=', 'source.announcement_id')->on('announcement.publish_generation', '=', 'source.publish_generation');
                })->where('source.notice_id', $noticeId)->where('source.user_id', $user->getKey())->where('notice.user_id', $user->getKey())
                ->where('notice.type', AccountNoticeType::NewsPublished->value)->where('announcement.status', 'published')
                ->where('announcement.publish_generation', 1)->whereNotNull('announcement.published_revision')
                ->where('announcement.published_at', '<=', now())->where('announcement.expires_at', '>', now())
                ->first(['announcement.id', 'announcement.scope_kind']);
            if ($row === null) {
                return null;
            }
            $mode = $this->installation->verifyMarker();
            if ($row->scope_kind === 'global') {
                if (! $this->eligibility->globalReader($user)) {
                    return null;
                }
                if (AppAdminInvariant::eligibleConsoleAccounts()->where('users.id', $user->getKey())->exists()) {
                    return ['news_announcement_id' => (string) $row->id, 'news_team_id' => null];
                }
                if ($mode === TeamsMode::TeamWorkspace) {
                    $team = TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                        ->where('membership.user_id', $user->getKey())->where('team.active', true)->orderBy('team.id')->value('team.id');
                    if (is_string($team)) {
                        return ['news_announcement_id' => (string) $row->id, 'news_team_id' => $team];
                    }
                }
            } elseif ($mode === TeamsMode::TeamWorkspace && $row->scope_kind === 'teams') {
                $teams = DB::table('portal_announcement_teams')->useWritePdo()->where('announcement_id', $row->id)->pluck('team_id')->all();
                $team = $this->eligibility->readerTeamIds($user, $teams)[0] ?? null;
                if ($team !== null) {
                    return ['news_announcement_id' => (string) $row->id, 'news_team_id' => $team];
                }
            }
        } catch (Throwable) {
            // An optional source or current access state must never break the private account inbox.
        }

        return null;
    }

    public function categoryAvailable(User $user): bool
    {
        try {
            if ($this->eligibility->globalReader($user)) {
                return AppAdminInvariant::eligibleConsoleAccounts()->where('users.id', $user->getKey())->exists()
                    || app(TeamWorkspaceAccess::class)->hasEligibleWorkspace($user);
            }

            return $this->eligibility->readerTeamIds($user) !== [];
        } catch (Throwable) {
            return false;
        }
    }
}
