<?php

namespace App\Services\Announcements;

use App\Enums\Announcements\AnnouncementMutation;
use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Access\AppAdminInvariant;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonPermissions;
use App\Services\Modules\Addons\AddonPolicy;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use Illuminate\Database\Query\Builder;

final class AnnouncementCurrentEligibility implements AnnouncementFeatureEligibility
{
    public function __construct(
        private readonly AddonPolicy $policy,
        private readonly AddonPermissions $permissions,
        private readonly InstallationProfile $installation,
    ) {}

    public function assertWriter(AnnouncementWriteContext $context, AnnouncementDraft $draft, AnnouncementMutation $action): void
    {
        $this->policy->requireEnabled(AddonKey::News);
        abort_unless($context->mode === $this->installation->verifyMarker(), 404);
        if ($context->ownTeamId !== null) {
            $key = 'team.announcements.'.$action->value;
            abort_unless($draft->scope === AnnouncementScope::Teams && $draft->teamIds === [$context->ownTeamId], 404);
            $permissions = $this->teamActorPermissions($context->actor, $context->ownTeamId, adminRequired: true);
            abort_unless(array_diff(['team.announcements.view', 'team.announcements.manage', $key], $permissions) === [], 403);
        }
    }

    public function readerUserIds(AnnouncementWriteContext $context, AnnouncementDraft $draft): Builder
    {
        $this->policy->requireEnabled(AddonKey::News);
        abort_unless($context->mode === $this->installation->verifyMarker(), 404);

        return $draft->scope === AnnouncementScope::Global
            ? $this->globalReaders()->select('users.id')
            : $this->teamReaders($draft->teamIds)->select('membership.user_id')->distinct();
    }

    public function globalReader(User $actor): bool
    {
        return $this->globalReaders()->where('users.id', $actor->getKey())->exists();
    }

    public function teamReader(User $actor, string $team): bool
    {
        return $this->teamReaders([$team])->where('membership.user_id', $actor->getKey())->exists();
    }

    /** @return list<string> */
    public function teamActorPermissions(User $actor, string $team, bool $adminRequired = false): array
    {
        $this->policy->requireEnabled(AddonKey::News);
        abort_unless($this->installation->verifyMarker() === TeamsMode::TeamWorkspace, 404);
        $query = $this->teamRolePermissions([$team])->where('membership.user_id', $actor->getKey());
        if ($adminRequired) {
            $query->where('membership.team_admin', true);
        }

        return $query->whereIn('news_permission.permission_key', $this->permissions->team(AddonKey::News))
            ->distinct()->orderBy('news_permission.permission_key')->pluck('news_permission.permission_key')->all();
    }

    /** @param list<string>|null $teams @return list<string> */
    public function readerTeamIds(User $actor, ?array $teams = null): array
    {
        $this->policy->requireEnabled(AddonKey::News);
        if ($this->installation->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return [];
        }

        return $this->teamRolePermissions($teams)->where('membership.user_id', $actor->getKey())
            ->where('news_permission.permission_key', 'team.announcements.view')->distinct()->orderBy('membership.team_id')->pluck('membership.team_id')->all();
    }

    /** Neutral invalidation recipients only; may be called just after disable. No content is projected. */
    public function affectedReaderIds(): Builder
    {
        abort_unless($this->permissions->registered(AddonKey::News), 404);
        $query = AppAdminInvariant::eligibleVerifiedAccounts()->where(function (Builder $accounts): void {
            $accounts->whereIn('users.id', AppAdminInvariant::eligibleAccountsWithPermissions(['announcements.view'])->select('users.id'));
            if ($this->installation->verifyMarker() === TeamsMode::TeamWorkspace) {
                $accounts->orWhereIn('users.id', $this->teamRolePermissions(null)->where('news_permission.permission_key', 'team.announcements.view')->select('membership.user_id')->distinct());
            }
        });

        return $query->select('users.id');
    }

    private function globalReaders(): Builder
    {
        $this->policy->requireEnabled(AddonKey::News);

        return AppAdminInvariant::eligibleAccountsWithPermissions(['announcements.view']);
    }

    /** @param list<string> $teams */
    private function teamReaders(array $teams): Builder
    {
        $this->policy->requireEnabled(AddonKey::News);

        return $this->teamRolePermissions($teams)->where('news_permission.permission_key', 'team.announcements.view');
    }

    /** @param list<string>|null $teams */
    private function teamRolePermissions(?array $teams): Builder
    {
        abort_unless($this->installation->verifyMarker() === TeamsMode::TeamWorkspace, 404);

        return TeamWorkspaceAccess::activeMemberships()
            ->join('teams as news_team', 'news_team.id', '=', 'membership.team_id')
            ->join('team_role_assignments as news_assignment', function ($join): void {
                $join->on('news_assignment.team_id', '=', 'membership.team_id')->on('news_assignment.membership_id', '=', 'membership.id');
            })->join('team_roles as news_role', function ($join): void {
                $join->on('news_role.team_id', '=', 'news_assignment.team_id')->on('news_role.id', '=', 'news_assignment.team_role_id');
            })->join('team_role_permissions as news_permission', function ($join): void {
                $join->on('news_permission.team_id', '=', 'news_role.team_id')->on('news_permission.team_role_id', '=', 'news_role.id');
            })->where('news_team.active', true)->where('news_role.active', true)
            ->when($teams !== null, fn (Builder $query) => $query->whereIn('membership.team_id', $teams));
    }
}
