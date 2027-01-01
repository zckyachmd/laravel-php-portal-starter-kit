<?php

namespace App\Services\Announcements;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Enums\Notifications\AccountNoticeType;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Teams\TeamWorkspaceAccess;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

final class AnnouncementNoticeAccess
{
    public function __construct(
        private readonly AddonPolicy $policy,
        private readonly AnnouncementCurrentEligibility $eligibility,
        private readonly InstallationProfile $installation,
    ) {}

    /** @return array{news_announcement_id:string,news_team_id:?string}|null */
    public function destination(User $user, string $noticeId): ?array
    {
        return $this->resolve($user, $noticeId, false);
    }

    /**
     * Titles are authorized private inbox presentation only, never stored in the
     * notice, broadcast event or push payload. Resolve the bounded inbox page under
     * a shared lock on the access mutation row, without a write on inbox GET.
     *
     * @param  list<string>  $noticeIds
     * @return array<string,array{news_announcement_id:string,news_team_id:?string,news_expires_at:string,news_scope_kind:string,news_title?:string}>
     */
    public function inboxPresentations(User $user, array $noticeIds): array
    {
        if ($noticeIds === []) {
            return [];
        }
        try {
            return DB::transaction(function () use ($user, $noticeIds): array {
                // Readers share the same mutex row as access/publication writers
                // without incrementing the sequence on every inbox GET.
                abort_unless(DB::table('access_locks')->useWritePdo()->where('id', 1)->sharedLock()->first() !== null, 503);
                $user->refresh()->unsetRelations();
                $presentations = [];
                foreach (array_slice(array_unique($noticeIds), 0, 20) as $id) {
                    $presentation = $this->resolve($user, $id, true);
                    if ($presentation !== null) {
                        $presentations[$id] = $presentation;
                    }
                }

                return $presentations;
            });
        } catch (Throwable) {
            return [];
        }
    }

    private function resolve(User $user, string $noticeId, bool $inbox): ?array
    {
        try {
            $this->policy->requireEnabled(AddonKey::News);
            if (! AppAdminInvariant::eligibleVerifiedAccounts()->where('users.id', $user->getKey())->exists()) {
                return null;
            }
            $row = DB::table('announcement_notice_sources as source')->useWritePdo()
                ->join('account_notices as notice', 'notice.id', '=', 'source.notice_id')
                ->join('announcements as announcement', function ($join): void {
                    $join->on('announcement.id', '=', 'source.announcement_id')->on('announcement.publish_generation', '=', 'source.publish_generation');
                })->where('source.notice_id', $noticeId)->where('source.user_id', $user->getKey())->where('notice.user_id', $user->getKey())
                ->where('notice.type', AccountNoticeType::NewsPublished->value)->where('announcement.status', 'published')
                ->where('announcement.notify_recipients', true)->where('announcement.publish_generation', 1)->whereNotNull('announcement.published_revision')
                ->where('announcement.published_at', '<=', now())->where('announcement.expires_at', '>', now())
                ->first($inbox ? ['announcement.id', 'announcement.scope_kind', 'announcement.title', 'announcement.expires_at'] : ['announcement.id', 'announcement.scope_kind']);
            if ($row === null) {
                return null;
            }
            $display = [];
            if ($inbox) {
                // Titles are plain text, never markdown/HTML. Strip tags and control
                // characters; leave an empty sanitized title as a neutral notification.
                $title = trim(preg_replace('/[\p{Cc}\p{Cf}\p{Z}]+/u', ' ', strip_tags((string) $row->title)) ?? '');
                $display = ['news_scope_kind' => $row->scope_kind, 'news_expires_at' => Carbon::parse($row->expires_at, 'UTC')->utc()->toISOString()];
                if ($title !== '') {
                    $display['news_title'] = mb_substr($title, 0, 120);
                }
            }
            $mode = $this->installation->verifyMarker();
            if ($row->scope_kind === 'global') {
                if (! $this->eligibility->globalReader($user)) {
                    return null;
                }
                if (AppAdminInvariant::eligibleConsoleAccounts()->where('users.id', $user->getKey())->exists()) {
                    return ['news_announcement_id' => (string) $row->id, 'news_team_id' => null, ...$display];
                }
                if ($mode === TeamsMode::TeamWorkspace) {
                    $team = TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                        ->where('membership.user_id', $user->getKey())->where('team.active', true)->orderBy('team.id')->value('team.id');
                    if (is_string($team)) {
                        return ['news_announcement_id' => (string) $row->id, 'news_team_id' => $team, ...$display];
                    }
                }
            } elseif ($mode === TeamsMode::TeamWorkspace && $row->scope_kind === 'teams') {
                $teams = DB::table('announcement_teams')->useWritePdo()->where('announcement_id', $row->id)->pluck('team_id')->all();
                $team = $this->eligibility->readerTeamIds($user, $teams)[0] ?? null;
                if ($team !== null) {
                    return ['news_announcement_id' => (string) $row->id, 'news_team_id' => $team, ...$display];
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
