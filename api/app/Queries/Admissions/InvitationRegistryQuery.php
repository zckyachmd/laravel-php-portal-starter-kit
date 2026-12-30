<?php

namespace App\Queries\Admissions;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Str;

final class InvitationRegistryQuery
{
    /** The caller supplies the already authorized exact app or team scope. */
    public function filtered(Builder $scope, array $filters, array $policy): Builder
    {
        $query = $scope->leftJoin('users as recipient', 'recipient.id', '=', 'portal_invitations.recipient_user_id')->select('portal_invitations.*');
        $expression = "CASE WHEN portal_invitations.state = 'pending' AND portal_invitations.expires_at <= ? THEN 'expired' WHEN portal_invitations.state = 'pending' AND (portal_invitations.invitation_epoch <> ? OR ? = 0) THEN 'invalidated' ELSE portal_invitations.state END";
        $stateArgs = [now(), $policy['invitation_epoch'], (int) $policy['invitation_enabled']];
        if (($filters['state'] ?? 'all') !== 'all') {
            $query->whereRaw('('.$expression.') = ?', [...$stateArgs, $filters['state']]);
        }
        $search = trim($filters['search'] ?? '');
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::lower($search)).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(recipient.name) LIKE ? ESCAPE '!'", [$pattern])->orWhereRaw("LOWER(portal_invitations.recipient_email) LIKE ? ESCAPE '!'", [$pattern]));
        }
        $direction = ($filters['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        if (($filters['sort'] ?? 'expires') === 'recipient') {
            $query->orderByRaw('LOWER(COALESCE(recipient.name, portal_invitations.recipient_email)) '.$direction)->orderBy('portal_invitations.recipient_email', $direction);
        } else {
            $query->orderBy('portal_invitations.expires_at', $direction);
        }
        $query->orderBy('portal_invitations.id');

        return $query;
    }
}
