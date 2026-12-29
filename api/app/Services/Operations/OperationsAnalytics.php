<?php

namespace App\Services\Operations;

use App\Models\User;
use App\Services\Settings\RuntimeSettings;
use App\Services\Telemetry\OperationsHealth;
use App\Services\Telemetry\OperationsTelemetry;
use App\Settings\OperationsSettings;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Throwable;

final class OperationsAnalytics
{
    public function __construct(private readonly OperationsAccess $access, private readonly OperationsTelemetry $telemetry) {}

    /** @return array<string,mixed> */
    public function report(User $actor, ?string $workspace, array $filters): array
    {
        abort_unless($this->access->can($actor, 'analytics', $workspace), 403);
        $scope = $this->access->scope($actor, $workspace, $filters['scope'] ?? 'all');
        $range = $this->access->range($actor, $filters, app(RuntimeSettings::class)->read(OperationsSettings::class)->analytics_retention_days);
        $module = $filters['module'] ?? 'all';
        $status = $this->telemetry->enabled() ? 'no_samples' : 'disabled';
        $payload = [
            'collection_status' => $status, 'from' => $range['from'], 'to' => $range['to'], 'timezone' => $range['timezone'], 'updated_at' => null,
            'summary' => ['actions' => null, 'active_accounts' => null, 'p95_ms' => null, 'error_rate' => null, 'eligible_requests' => null],
            'trend' => [], 'modules' => [], 'operation_breakdown' => [], 'request_categories' => [],
            'health' => $workspace === null ? app(OperationsHealth::class)->report() : [],
            'filters' => ['modules' => OperationEvents::modules(), 'scopes' => $this->access->scopes($actor, $workspace)],
        ];
        if (! $this->telemetry->enabled()) {
            return $payload;
        }
        try {
            $query = $this->bucketQuery('portal_analytics_buckets', $scope, $module, $range);
            $rows = (clone $query)->selectRaw('module, operation, duration_ms, result, SUM(requests) AS count, MAX(updated_at) AS last_at')
                ->groupBy('module', 'operation', 'duration_ms', 'result')->get();
            if ($rows->isEmpty()) {
                return $payload;
            }
            $summary = $this->metrics($rows->all());
            // No union of scoped cohort identifiers, and no partial-period distinct count.
            $accounts = null;
            if ($scope !== 'all' && $range['start']->greaterThanOrEqualTo(CarbonImmutable::now('UTC')->subDays(OperationsTelemetry::ADOPTION_DAYS)->startOfHour())) {
                $count = $this->bucketQuery('portal_analytics_adoption', $scope, $module, $range)->distinct()->count('cohort_key');
                $accounts = $count >= OperationsTelemetry::MIN_COHORT ? $count : null;
            }
            $payload['collection_status'] = 'collecting';
            $payload['updated_at'] = CarbonImmutable::parse((string) $rows->max('last_at'), 'UTC')->utc()->toIso8601String();
            $payload['summary'] = [...$summary, 'active_accounts' => $accounts];
            $dates = [];
            foreach ((clone $query)->selectRaw('bucket_start, result, SUM(requests) AS count')->groupBy('bucket_start', 'result')->get() as $row) {
                $date = CarbonImmutable::parse($row->bucket_start, 'UTC')->setTimezone($range['timezone'])->toDateString();
                $dates[$date] ??= ['date' => $date, 'actions' => 0, 'eligible_requests' => 0];
                $dates[$date]['eligible_requests'] += (int) $row->count;
                $dates[$date]['actions'] += $row->result === 'success' ? (int) $row->count : 0;
            }
            ksort($dates);
            $payload['trend'] = array_values($dates);
            foreach ($rows->groupBy('module') as $key => $group) {
                $metrics = $this->metrics($group->all());
                $payload['modules'][] = ['key' => $key, 'label' => OperationEvents::MODULES[$key] ?? 'Module', ...$metrics,
                    'share' => $summary['actions'] > 0 ? round($metrics['actions'] * 100 / $summary['actions'], 2) : null];
            }
            usort($payload['modules'], fn ($a, $b) => [$b['actions'], $a['key']] <=> [$a['actions'], $b['key']]);
            foreach ($rows->groupBy('operation') as $key => $group) {
                $metrics = $this->metrics($group->all());
                $label = OperationsTelemetry::label($key);
                $payload['operation_breakdown'][] = ['key' => $key, 'label' => $label, 'actions' => $metrics['actions'], 'share' => $summary['actions'] > 0 ? round($metrics['actions'] * 100 / $summary['actions'], 2) : null];
                $payload['request_categories'][] = ['key' => $key, 'label' => $label, 'p95_ms' => $metrics['p95_ms'], 'error_rate' => $metrics['error_rate'], 'eligible_requests' => $metrics['eligible_requests']];
            }

            return $payload;
        } catch (Throwable) {
            // Never fabricate healthy values when collection or the store is unavailable.
            $payload['collection_status'] = 'unavailable';
            $payload['updated_at'] = null;
            $payload['summary'] = ['actions' => null, 'active_accounts' => null, 'p95_ms' => null, 'error_rate' => null, 'eligible_requests' => null];
            $payload['trend'] = $payload['modules'] = $payload['operation_breakdown'] = $payload['request_categories'] = [];

            return $payload;
        }
    }

    private function bucketQuery(string $table, string $scope, string $module, array $range): Builder
    {
        return DB::table($table)->useWritePdo()->where('bucket_start', '>=', $range['start'])->where('bucket_start', '<', $range['end'])
            ->when($scope !== 'all', fn (Builder $q) => $q->where('scope_key', $scope))
            ->when($module !== 'all', fn (Builder $q) => $q->where('module', $module));
    }

    /** @return array{actions:int,p95_ms:?int,error_rate:?float,eligible_requests:int} */
    private function metrics(array $rows): array
    {
        $total = $actions = $errors = 0;
        $durations = [];
        foreach ($rows as $row) {
            $count = (int) $row->count;
            $total += $count;
            $actions += $row->result === 'success' ? $count : 0;
            $errors += $row->result === 'server_error' ? $count : 0;
            $bucket = (int) $row->duration_ms;
            $durations[$bucket] = ($durations[$bucket] ?? 0) + $count;
        }
        $p95 = null;
        if ($total > 0) {
            ksort($durations);
            $threshold = (int) ceil($total * .95);
            $seen = 0;
            foreach ($durations as $bucket => $count) {
                $seen += $count;
                if ($seen >= $threshold) {
                    $p95 = $bucket;
                    break;
                }
            }
        }

        return ['actions' => $actions, 'p95_ms' => $p95, 'error_rate' => $total > 0 ? round($errors * 100 / $total, 2) : null, 'eligible_requests' => $total];
    }
}
