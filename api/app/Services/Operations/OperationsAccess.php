<?php

namespace App\Services\Operations;

use App\Enums\Installation\TeamsMode;
use App\Models\Team;
use App\Models\User;
use App\Services\Account\AccountPreferences;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Teams\TeamAccess;
use App\Services\Teams\TeamWorkspaceAccess;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class OperationsAccess
{
    public function __construct(
        private readonly PortalSession $portal,
        private readonly InstallationProfile $installation,
        private readonly TeamAccess $teams,
        private readonly TeamWorkspaceAccess $workspace,
        private readonly AccountPreferences $preferences,
    ) {}

    public function teamsInstalled(): bool
    {
        return $this->installation->verifyMarker() === TeamsMode::TeamWorkspace;
    }

    public function actor(Request $request): User
    {
        $user = $this->portal->user();
        abort_unless($user !== null, 401);
        $state = $this->portal->state($request);
        abort_unless(in_array($state, ['authenticated', 'team_workspace'], true), 403);

        return $user;
    }

    public function can(User $user, string $projection, ?string $team = null, bool $export = false, bool $consoleTeam = false): bool
    {
        if (! $user->isActive() || ! $user->hasVerifiedEmail() || ! in_array($projection, ['activity', 'audit', 'analytics'], true)) {
            return false;
        }
        $permission = $projection.'.'.($export ? 'export' : 'view');
        $view = $projection.'.view';
        if ($team === null) {
            $grants = $this->portal->grantedCapabilities($user);

            return array_diff([PortalSession::ENTRY_PERMISSION, $view, $permission], $grants) === [];
        }
        if ($consoleTeam) {
            // Console Team tabs can reuse the existing global export with the exact team scope.
            // The same global export and Team-view grants are required at every export stage.
            return $projection !== 'analytics' && $this->canApplicationTeam($user, $projection)
                && (! $export || $this->can($user, $projection, export: true))
                && DB::table('teams')->useWritePdo()->where('id', $team)->exists();
        }
        if (! $this->teamsInstalled() || ! $this->workspace->eligible($user, $team)) {
            return false;
        }
        $record = Team::query()->useWritePdo()->whereKey($team)->where('active', true)->first();
        if ($record === null) {
            return false;
        }
        $keys = $this->teams->scoped($user, $record)['permissions'];

        return array_diff(['team.'.$view, 'team.'.$permission], $keys) === [];
    }

    public function canSeeApplicationTeams(User $actor): bool
    {
        return $this->teamsInstalled() && $this->teams->global($actor);
    }

    private function canApplicationTeam(User $actor, string $projection, bool $detail = false): bool
    {
        return $this->canSeeApplicationTeams($actor)
            && $this->teams->global($actor, 'teams.'.$projection.'.view')
            && (! $detail || $this->teams->global($actor, 'teams.'.$projection.'.detail'));
    }

    public function canDetail(User $actor, string $projection, ?string $team, bool $consoleTeam = false): bool
    {
        if (! in_array($projection, ['activity', 'audit'], true) || ! $this->can($actor, $projection, $team, consoleTeam: $consoleTeam)) {
            return false;
        }
        if ($team === null) {
            // Application-only events retain the existing independent Operations grant.
            return true;
        }
        if ($consoleTeam) {
            return $this->canApplicationTeam($actor, $projection, detail: true);
        }
        $record = Team::query()->useWritePdo()->whereKey($team)->where('active', true)->first();

        return $record !== null && in_array('team.'.$projection.'.detail', $this->teams->scoped($actor, $record)['permissions'], true)
            && DB::table('permissions')->useWritePdo()->where('name', 'teams.'.$projection.'.detail')->where('guard_name', 'web')->exists();
    }

    public function canEventDetail(User $actor, string $projection, ?string $workspace, ?string $scopeId, bool $consoleTeam = false): bool
    {
        if ($workspace !== null) {
            return $scopeId === $workspace && $this->canDetail($actor, $projection, $workspace, $consoleTeam);
        }

        return $this->canDetail($actor, $projection, null)
            && ($scopeId === null || $this->canApplicationTeam($actor, $projection, detail: true));
    }

    private function canIncludeTeams(User $actor, ?string $projection): bool
    {
        if ($projection === 'analytics') {
            return $this->canSeeApplicationTeams($actor);
        }
        if ($projection !== null) {
            return $this->canApplicationTeam($actor, $projection);
        }

        return ($this->can($actor, 'activity') && $this->canApplicationTeam($actor, 'activity'))
            || ($this->can($actor, 'audit') && $this->canApplicationTeam($actor, 'audit'))
            || ($this->can($actor, 'analytics') && $this->canSeeApplicationTeams($actor));
    }

    /** @return list<array{id:string,label:string}> */
    public function scopes(User $actor, ?string $workspace, ?string $projection = null): array
    {
        if ($workspace !== null) {
            $team = Team::query()->useWritePdo()->whereKey($workspace)->firstOrFail();

            return [['id' => (string) $team->getKey(), 'label' => $team->name]];
        }
        $items = [['id' => 'app', 'label' => 'Application']];
        if ($this->canIncludeTeams($actor, $projection)) {
            if ($projection === 'audit') {
                $items[] = ['id' => 'team', 'label' => 'Team scope'];
            }
            $items = [...$items, ...DB::table('teams')->useWritePdo()->orderBy('name')->orderBy('id')->limit(200)->get(['id', 'name'])
                ->map(fn ($row) => ['id' => (string) $row->id, 'label' => (string) $row->name])->all()];
        }

        return $items;
    }

    public function scope(User $actor, ?string $workspace, string $scope, string $projection = 'analytics'): string
    {
        if ($workspace !== null) {
            if ($scope !== 'all' && $scope !== $workspace) {
                abort(404);
            }

            return $workspace;
        }
        if ($scope === 'all') {
            return $this->canIncludeTeams($actor, $projection) ? 'all' : 'app';
        }
        if ($scope === 'app') {
            return 'app';
        }
        if ($scope === 'team') {
            abort_unless($projection === 'audit' && $this->canIncludeTeams($actor, $projection), 404);

            return 'team';
        }
        abort_unless(Str::isUuid($scope) && $this->canIncludeTeams($actor, $projection) && DB::table('teams')->useWritePdo()->where('id', $scope)->exists(), 404);

        return $scope;
    }

    /** @return array{from:string,to:string,timezone:string,start:CarbonImmutable,end:CarbonImmutable} */
    public function range(User $actor, array $filters, int $days): array
    {
        $timezone = $filters['_timezone'] ?? $this->preferences->effective($actor)['timezone'];
        $today = CarbonImmutable::now($timezone)->startOfDay();
        $from = isset($filters['from']) ? CarbonImmutable::createFromFormat('!Y-m-d', $filters['from'], $timezone) : $today->subDays(min(6, $days - 1));
        $to = isset($filters['to']) ? CarbonImmutable::createFromFormat('!Y-m-d', $filters['to'], $timezone) : $today;
        if (! $from instanceof CarbonImmutable || ! $to instanceof CarbonImmutable || $from->greaterThan($to) || $to->greaterThan($today) || $from->lessThan($today->subDays($days - 1))) {
            throw ValidationException::withMessages(['from' => ['Choose a date range inside the available history window.']]);
        }

        return ['from' => $from->toDateString(), 'to' => $to->toDateString(), 'timezone' => $timezone, 'start' => $from->utc(), 'end' => $to->addDay()->utc()];
    }
}
