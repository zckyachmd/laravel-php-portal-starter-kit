<?php

namespace App\Services\Telemetry;

use App\Models\User;
use App\Services\Settings\RuntimeSettings;
use App\Settings\OperationsSettings;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

final class OperationsTelemetry
{
    public const AGGREGATE_DAYS = 90;

    public const ADOPTION_DAYS = 14;

    public const MIN_COHORT = 5;

    /** Request templates are registered here, never derived from a request URL. */
    public const ROUTES = [
        'GET api/v1/users' => ['users', 'users.list', 'User directory'],
        'GET api/v1/users/{user}' => ['users', 'users.detail', 'User detail'],
        'PATCH api/v1/users/{user}/app-roles' => ['users', 'users.assign', 'Role assignment'],
        'PATCH api/v1/users/{user}/status' => ['users', 'users.status', 'Account status'],
        'POST api/v1/users/{user}/revoke-sessions' => ['users', 'users.revoke-sessions', 'Session revocation'],
        'POST api/v1/users/export' => ['users', 'users.export', 'Directory export'],
        'GET api/v1/users/invitations' => ['users', 'users.invitations', 'Invitation registry'],
        'POST api/v1/users/invitations' => ['users', 'users.invite', 'Invitation issuance'],
        'GET api/v1/users/access-requests' => ['users', 'users.requests', 'Access requests'],
        'GET api/v1/roles' => ['roles', 'roles.list', 'Role directory'],
        'GET api/v1/roles/{role}' => ['roles', 'roles.detail', 'Role detail'],
        'POST api/v1/roles' => ['roles', 'roles.create', 'Role creation'],
        'PATCH api/v1/roles/{role}' => ['roles', 'roles.update', 'Role update'],
        'POST api/v1/roles/{role}/archive' => ['roles', 'roles.archive', 'Role archive'],
        'POST api/v1/roles/{role}/restore' => ['roles', 'roles.restore', 'Role restore'],
        'GET api/v1/teams' => ['teams', 'teams.list', 'Team directory'],
        'GET api/v1/teams/{team}' => ['teams', 'teams.detail', 'Team detail'],
        'GET api/v1/teams/{team}/members' => ['teams', 'teams.members', 'Team members'],
        'POST api/v1/teams/{team}/members' => ['teams', 'teams.assign', 'Member assignment'],
        'GET api/v1/teams/{team}/roles' => ['teams', 'teams.roles', 'Team roles'],
        'GET api/v1/teams/{team}/invitations' => ['teams', 'teams.invitations', 'Team invitations'],
        'POST api/v1/teams/{team}/invitations' => ['teams', 'teams.invite', 'Team invitation issuance'],
        'GET api/v1/workspace/{team}' => ['teams', 'teams.detail', 'Team detail'],
        'GET api/v1/workspace/{team}/members' => ['teams', 'teams.members', 'Team members'],
        'POST api/v1/workspace/{team}/members' => ['teams', 'teams.assign', 'Member assignment'],
        'GET api/v1/workspace/{team}/roles' => ['teams', 'teams.roles', 'Team roles'],
        'GET api/v1/workspace/{team}/invitations' => ['teams', 'teams.invitations', 'Team invitations'],
        'POST api/v1/workspace/{team}/invitations' => ['teams', 'teams.invite', 'Team invitation issuance'],
        'GET api/v1/modules' => ['modules', 'modules.list', 'Module registry'],
        'PATCH api/v1/modules/navigation' => ['modules', 'modules.navigation', 'Navigation update'],
        'GET api/v1/settings/application' => ['settings', 'settings.application', 'Application settings'],
        'PATCH api/v1/settings/application' => ['settings', 'settings.application.update', 'Application update'],
        'GET api/v1/settings/authentication' => ['settings', 'settings.authentication', 'Authentication policy'],
        'PATCH api/v1/settings/authentication' => ['settings', 'settings.authentication.update', 'Authentication policy update'],
        'GET api/v1/settings/access-registration' => ['settings', 'settings.access', 'Access policy'],
        'PATCH api/v1/settings/access-registration' => ['settings', 'settings.access.update', 'Access policy update'],
        'GET api/v1/operations/logs/{projection}' => ['logs', 'logs.list', 'Logs listing'],
        'GET api/v1/workspace/{team}/operations/logs/{projection}' => ['logs', 'logs.list', 'Logs listing'],
        'GET api/v1/operations/analytics' => ['analytics', 'analytics.read', 'Analytics'],
        'GET api/v1/workspace/{team}/operations/analytics' => ['analytics', 'analytics.read', 'Analytics'],
    ];

    public function enabled(): bool
    {
        try {
            return app(RuntimeSettings::class)->read(OperationsSettings::class)->analytics_enabled;
        } catch (Throwable) {
            return false;
        }
    }

    public function collect(string $template, string $scope, User $actor, int $status, int $elapsedMs): void
    {
        if (! $this->enabled() || ! isset(self::ROUTES[$template])) {
            return;
        }
        try {
            DB::transaction(function () use ($template, $scope, $actor, $status, $elapsedMs): void {
                // Shared readers are concurrent on PostgreSQL; an operator's
                // exclusive policy update cannot race with a subsequent write.
                DB::table('portal_settings_revisions')->useWritePdo()->where('domain', 'operations')->sharedLock()->firstOrFail();
                if (! $this->enabled()) {
                    return;
                }
                [$module, $operation] = self::ROUTES[$template];
                $result = $status >= 500 ? 'server_error' : ($status >= 400 ? 'client_error' : ($status >= 200 && $status < 300 ? 'success' : 'other'));
                $bucket = 60000;
                foreach ([10, 25, 50, 100, 200, 400, 800, 1500, 3000, 6000, 10000, 30000, 60000] as $limit) {
                    if ($elapsedMs <= $limit) {
                        $bucket = $limit;
                        break;
                    }
                }
                $now = CarbonImmutable::now('UTC');
                $hour = $now->startOfHour();
                DB::table('portal_analytics_buckets')->upsert([
                    'bucket_start' => $hour, 'scope_key' => $scope, 'module' => $module, 'operation' => $operation,
                    'duration_ms' => $bucket, 'result' => $result, 'requests' => 1, 'updated_at' => $now,
                ], ['bucket_start', 'scope_key', 'module', 'operation', 'duration_ms', 'result'], ['requests' => DB::raw('portal_analytics_buckets.requests + 1'), 'updated_at']);
                if ($result === 'success') {
                    // A scope-specific HMAC is not retained beyond the short cohort window.
                    // No cross-team identity joins; only minimum-size aggregate counts are returned.
                    $key = hash_hmac('sha256', 'operations-adoption|'.$scope.'|'.$actor->getKey(), (string) config('app.key'));
                    DB::table('portal_analytics_adoption')->insertOrIgnore(['bucket_start' => $hour, 'scope_key' => $scope, 'module' => $module, 'cohort_key' => $key]);
                }
            });
        } catch (Throwable) {
            // Observability is deliberately non-blocking to domain request outcomes.
            // No raw exception, request, or identity is recorded or sent externally.
        }
    }

    public function pruneExpired(): void
    {
        $days = app(RuntimeSettings::class)->read(OperationsSettings::class)->analytics_retention_days;
        $now = CarbonImmutable::now('UTC');
        DB::table('portal_analytics_adoption')->where('bucket_start', '<', $now->subDays(min(self::ADOPTION_DAYS, $days))->startOfHour())->delete();
        DB::table('portal_analytics_buckets')->where('bucket_start', '<', $now->subDays($days)->startOfHour())->delete();
    }

    public static function label(string $operation): string
    {
        foreach (self::ROUTES as [, $key, $label]) {
            if ($key === $operation) {
                return $label;
            }
        }

        return 'Operation';
    }
}
