<?php

namespace App\Queries\Announcements;

use App\Enums\Announcements\AnnouncementScope;
use App\Enums\Installation\TeamsMode;
use App\Services\Access\AppAdminInvariant;
use App\Services\Teams\TeamWorkspaceAccess;
use App\Support\Announcements\AnnouncementDraft;
use App\Support\Announcements\AnnouncementWriteContext;
use Illuminate\Database\Query\Builder;

/** Shared review estimate and committed snapshot filter; caller provides server-authorized candidate query. */
final class AnnouncementRecipientQuery
{
    public static function query(AnnouncementWriteContext $context, AnnouncementDraft $draft, Builder $candidates): Builder
    {
        $eligible = AppAdminInvariant::eligibleVerifiedAccounts()->whereIn('users.id', $candidates);
        if ($draft->scope === AnnouncementScope::Teams) {
            $eligible->whereIn('users.id', TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                ->where('team.active', true)->whereIn('membership.team_id', $draft->teamIds)->select('membership.user_id'));
        } else {
            $eligible->where(function (Builder $accounts) use ($context): void {
                $accounts->whereIn('users.id', AppAdminInvariant::eligibleConsoleAccounts()->select('users.id'));
                if ($context->mode === TeamsMode::TeamWorkspace) {
                    $accounts->orWhereIn('users.id', TeamWorkspaceAccess::activeMemberships()->join('teams as team', 'team.id', '=', 'membership.team_id')
                        ->where('team.active', true)->select('membership.user_id'));
                }
            });
        }

        return $eligible;
    }
}
