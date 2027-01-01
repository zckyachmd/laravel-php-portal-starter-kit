<?php

namespace App\Queries\Operations;

use App\Models\User;
use App\Services\Operations\OperationEvents;
use App\Services\Operations\OperationsAccess;
use App\Services\Operations\OperationsLogs;
use App\Services\Operations\OperationsLogSearch;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class OperationsLogQuery
{
    public function __construct(private readonly OperationsAccess $access) {}

    public function filtered(User $actor, string $projection, ?string $workspace, array $filters, bool $consoleTeam = false): Builder
    {
        $scope = $this->access->scope($actor, $workspace, $filters['scope'] ?? 'all', $projection);
        $range = $this->access->range($actor, $filters, OperationsLogs::visibilityDays($projection));
        $changedKey = $filters['changed_key'] ?? null;
        if ($changedKey !== null) {
            abort_unless($projection === 'audit' && in_array($changedKey, OperationsLogSearch::keys(), true), 422);
            // A change key is detail evidence. Every possible row in the resolved
            // scope must be visible as detail, including counters.
            abort_unless($workspace !== null
                ? $this->access->canDetail($actor, $projection, $workspace, $consoleTeam)
                : $this->access->canEventDetail($actor, $projection, null, $scope === 'app' ? null : 'team'), 403);
            if (CarbonImmutable::parse($range['from'])->diffInDays(CarbonImmutable::parse($range['to'])) >= 31) {
                throw ValidationException::withMessages(['changed_key' => ['Choose at most 31 days when searching changed fields.']]);
            }
        }
        $query = $this->query($projection, $scope, $range['start'], $range['end'], $filters['outcome'] ?? 'all', changedKey: $changedKey);
        foreach (['actor_kind', 'target_type', 'event_ref'] as $filter) {
            if (isset($filters[$filter])) {
                $query->where($filter === 'event_ref' ? 'id' : $filter, $filters[$filter]);
            }
        }
        foreach (['module', 'action'] as $filter) {
            if (($filters[$filter] ?? 'all') !== 'all') {
                $query->where($filter, $filters[$filter]);
            }
        }
        if (trim($filters['search'] ?? '') !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower(trim($filters['search']))).'%';
            $query->where(fn (Builder $q) => $q->whereRaw("LOWER(actor_label) LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("LOWER(target_label) LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("LOWER(action_label) LIKE ? ESCAPE '!'", [$pattern]));
        }
        $direction = ($filters['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';

        return $query->orderBy('event_time', $direction)->orderBy('id', $direction);
    }

    public function query(string $projection, string $scope, CarbonImmutable $start, CarbonImmutable $end, string $outcome, bool $detail = false, ?string $changedKey = null): Builder
    {
        $q = DB::table('activity_log as e')->useWritePdo()
            ->leftJoin('users as actor', 'actor.id', '=', 'e.causer_id')
            ->leftJoin('users as target_user', fn ($join) => $join->on(DB::raw('CAST(target_user.id AS TEXT)'), '=', 'e.target_ref')->where('e.log_name', 'user'))
            ->leftJoin('roles as app_role', fn ($join) => $join->on(DB::raw('CAST(app_role.id AS TEXT)'), '=', 'e.target_ref')->where('e.log_name', 'role'))
            ->leftJoin('invitations as invitation', fn ($join) => $join->on(DB::raw('CAST(invitation.id AS TEXT)'), '=', 'e.target_ref')->where('e.log_name', 'invitation'))
            ->leftJoin('access_requests as request', fn ($join) => $join->on(DB::raw('CAST(request.id AS TEXT)'), '=', 'e.target_ref')->where('e.log_name', 'request'))
            ->leftJoin('users as invitation_recipient', 'invitation_recipient.id', '=', 'invitation.recipient_user_id')
            ->leftJoin('users as request_recipient', 'request_recipient.id', '=', 'request.user_id')
            ->where('e.created_at', '>=', $start)->where('e.created_at', '<', $end)
            ->where($projection === 'activity' ? 'e.activity_visible' : 'e.audit_visible', true);
        // Evidence has a fixed scope; admission must still resolve to its exact
        // current resource without revealing recipients of an unrelated scope.
        foreach (['invitation', 'request'] as $resource) {
            $q->where(fn (Builder $eligible) => $eligible->where('e.log_name', '<>', $resource)
                ->orWhere(fn (Builder $matching) => $matching->whereNotNull($resource.'.id')
                    ->where(fn (Builder $current) => $current
                        ->where(fn (Builder $app) => $app->where($resource.'.scope', 'app')->whereNull($resource.'.team_id')->whereNull('e.scope_team_id'))
                        ->orWhere(fn (Builder $team) => $team->where($resource.'.scope', 'team')->whereNotNull('e.scope_team_id')->whereColumn($resource.'.team_id', 'e.scope_team_id')))));
        }
        $scopeLabel = "'Application'";
        $teamLabel = "'Team'";
        $memberLabel = "'Member'";
        $roleLabel = "'Team role'";
        $memberId = 'NULL';
        $linkedTeamId = 'NULL';
        if ($this->access->teamsInstalled()) {
            $q->leftJoin('teams as scope_team', 'scope_team.id', '=', 'e.scope_team_id')
                ->leftJoin('team_memberships as membership', fn ($join) => $join->on('membership.team_id', '=', 'e.scope_team_id')->on(DB::raw('CAST(membership.id AS TEXT)'), '=', 'e.target_ref')->where('e.log_name', 'team')->where('e.target_type', 'member'))
                ->leftJoin('users as member', 'member.id', '=', 'membership.user_id')
                ->leftJoin('team_roles as team_role', fn ($join) => $join->on('team_role.team_id', '=', 'e.scope_team_id')->on(DB::raw('CAST(team_role.id AS TEXT)'), '=', 'e.target_ref')->where('e.log_name', 'team')->where('e.target_type', 'role'))
                ->where(fn (Builder $valid) => $valid->whereNull('e.scope_team_id')->orWhereNotNull('scope_team.id'));
            $scopeLabel = "COALESCE(scope_team.name, 'Application')";
            $teamLabel = 'scope_team.name';
            $memberLabel = "COALESCE(member.name, 'Member')";
            $roleLabel = "COALESCE(team_role.name, 'Team role')";
            $memberId = 'member.id';
            $linkedTeamId = "CASE WHEN e.log_name = 'team' AND e.target_type = 'team' AND e.target_ref = CAST(scope_team.id AS TEXT) THEN scope_team.id ELSE NULL END";
        } else {
            $q->whereNull('e.scope_team_id');
        }
        if ($scope === 'app') {
            $q->whereNull('e.scope_team_id');
        } elseif ($scope === 'team') {
            $q->whereNotNull('e.scope_team_id');
        } elseif ($scope !== 'all') {
            $q->where('e.scope_team_id', $scope);
        }
        if ($outcome !== 'all') {
            $q->where('e.outcome', $outcome);
        }
        if ($changedKey !== null) {
            $q->whereJsonContainsKey('e.attribute_changes->'.$changedKey);
        }
        // The published registry, not arbitrary message text, bounds both views.
        $q->where(function (Builder $registered) use ($projection): void {
            foreach (OperationEvents::EVENTS as $source => $events) {
                $codes = OperationEvents::codes($source, $projection);
                if ($codes !== []) {
                    $registered->orWhere(fn (Builder $branch) => $branch->where('e.log_name', $source)->whereIn('e.event', $codes));
                }
            }
        });
        $targetLabel = "CASE e.log_name
            WHEN 'role' THEN app_role.name WHEN 'user' THEN target_user.name WHEN 'account' THEN 'Own account'
            WHEN 'settings_auth' THEN 'Authentication policy' WHEN 'settings_access' THEN 'Access policy' WHEN 'settings_mfa' THEN 'MFA rules'
            WHEN 'settings_runtime' THEN CASE e.revision_domain WHEN 'operations' THEN 'Operations policy' WHEN 'announcements' THEN 'Announcement policy' WHEN 'chat' THEN 'Chat policy' ELSE 'Authentication policy' END
            WHEN 'settings_app' THEN 'Application' WHEN 'navigation' THEN 'Navigation' WHEN 'catalog' THEN 'Navigation catalogue'
            WHEN 'directory_export' THEN CASE e.event WHEN 'invitations.exported' THEN 'Invitation list' ELSE 'Users directory' END
            WHEN 'team' THEN CASE e.target_type WHEN 'member' THEN $memberLabel WHEN 'join_code' THEN 'Join code' WHEN 'role' THEN $roleLabel ELSE $teamLabel END
            WHEN 'news' THEN 'Announcement' WHEN 'invitation' THEN COALESCE(invitation_recipient.name, 'Intended recipient')
            WHEN 'request' THEN COALESCE(request_recipient.name, 'Intended recipient')
            WHEN 'default_access' THEN 'Registration default access' WHEN 'operations_export' THEN 'Operations export' ELSE 'Unavailable target' END";
        $q->selectRaw("CAST(e.id AS TEXT) AS id, e.log_name AS source, CAST(e.id AS TEXT) AS event_id, e.created_at AS event_time,
            e.module, e.log_name || '.' || e.event AS action, e.description AS action_label, e.outcome, e.target_type,
            COALESCE($targetLabel, 'Unavailable target') AS target_label, e.actor_kind,
            CASE WHEN e.actor_kind = 'system' THEN 'System' ELSE COALESCE(actor.name, 'Account') END AS actor_label,
            CAST(e.scope_team_id AS TEXT) AS scope_id, $scopeLabel AS scope_label, e.revision AS version");
        if ($detail) {
            $linkedTarget = "CASE e.log_name WHEN 'user' THEN target_user.id WHEN 'team' THEN $memberId WHEN 'invitation' THEN invitation_recipient.id WHEN 'request' THEN request_recipient.id ELSE NULL END";
            $q->selectRaw("CAST(actor.id AS TEXT) AS linked_actor_id, CAST($linkedTarget AS TEXT) AS linked_target_user_id, CAST($linkedTeamId AS TEXT) AS linked_target_team_id, e.attribute_changes");
        }

        return DB::query()->useWritePdo()->fromSub($q, 'events');
    }
}
