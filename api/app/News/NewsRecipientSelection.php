<?php

namespace App\News;

use App\Access\AppAdminInvariant;
use App\Installation\TeamsMode;
use App\Teams\TeamWorkspaceAccess;
use Illuminate\Database\Query\Builder;

/** Shared review estimate and committed snapshot filter; caller provides server-authorized candidate query. */
final class NewsRecipientSelection
{
    public static function query(NewsWriteContext $context, NewsDraft $draft, Builder $candidates): Builder
    {
        $eligible = AppAdminInvariant::eligibleVerifiedAccounts()->whereIn('users.id', $candidates);
        if ($draft->scope === NewsScope::Teams) {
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
