<?php

namespace App\Http\Controllers\Api\V1;

use App\Models\User;
use App\Services\Operations\OperationEvents;
use App\Services\Operations\OperationsAccess;
use App\Services\Operations\OperationsAnalytics;
use App\Services\Operations\OperationsExports;
use App\Services\Operations\OperationsLogs;
use App\Services\Operations\OperationsLogSearch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class OperationsController
{
    public function __construct(private readonly OperationsAccess $access, private readonly OperationsLogs $logs, private readonly OperationsAnalytics $analytics, private readonly OperationsExports $exports) {}

    public function scopes(Request $request): JsonResponse
    {
        $actor = $this->access->actor($request);
        $team = $this->team($request);
        $consoleTeam = $this->consoleTeam($request);
        $activity = $this->access->can($actor, 'activity', $team, consoleTeam: $consoleTeam);
        $audit = $this->access->can($actor, 'audit', $team, consoleTeam: $consoleTeam);
        $analytics = $this->access->can($actor, 'analytics', $team, consoleTeam: $consoleTeam);

        return response()->json([
            'scopes' => $activity || $audit || $analytics ? $this->access->scopes($actor, $team) : [],
            'can_activity' => $activity, 'can_audit' => $audit, 'can_analytics' => $analytics,
            'can_activity_detail' => $activity && $this->access->canDetail($actor, 'activity', $team, $consoleTeam),
            'can_audit_detail' => $audit && $this->access->canDetail($actor, 'audit', $team, $consoleTeam),
            'can_activity_export' => $activity && $this->exports->available() && $this->access->can($actor, 'activity', $team, export: true, consoleTeam: $consoleTeam),
            'can_audit_export' => $audit && $this->exports->available() && $this->access->can($actor, 'audit', $team, export: true, consoleTeam: $consoleTeam),
            'log_options' => [
                'activity' => $activity ? $this->logOptions($actor, 'activity', $team) : null,
                'audit' => $audit ? $this->logOptions($actor, 'audit', $team) : null,
            ],
        ]);
    }

    /** Validated picker choices and date window, scoped to its authorized projection. */
    private function logOptions(User $actor, string $projection, ?string $team): array
    {
        return [
            'history_days' => OperationsLogs::visibilityDays($projection),
            'modules' => OperationEvents::modules(),
            'actions' => OperationEvents::actions($projection),
            'scopes' => $this->access->scopes($actor, $team, $projection),
        ];
    }

    public function index(Request $request): JsonResponse
    {
        $actor = $this->access->actor($request);
        $projection = $this->projection($request);
        $team = $this->team($request);
        $consoleTeam = $this->consoleTeam($request);
        abort_unless($this->access->can($actor, $projection, $team, consoleTeam: $consoleTeam), 403);
        $filters = $this->validated($request->query(), $this->rules($projection, paginated: true));

        return response()->json($this->logs->listing($actor, $projection, $team, $filters, $consoleTeam));
    }

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->logs->detail($this->access->actor($request), $this->projection($request), $this->team($request), (string) $request->route('id'), $this->consoleTeam($request)));
    }

    public function analytics(Request $request): JsonResponse
    {
        $actor = $this->access->actor($request);
        $team = $this->team($request);
        abort_unless($this->access->can($actor, 'analytics', $team), 403);
        $filters = $this->validated($request->query(), $this->rangeRules());

        return response()->json($this->analytics->report($actor, $team, $filters));
    }

    public function export(Request $request): JsonResponse
    {
        $actor = $this->access->actor($request);
        $projection = $this->projection($request);
        $team = $this->team($request);
        abort_unless($this->access->can($actor, $projection, $team, export: true), 403);
        $input = $this->validated($request->all(), [
            'filters' => ['present', 'array'],
            'columns' => ['sometimes', 'required', 'array', 'list', 'min:1', 'max:7'],
            'columns.*' => ['required', 'string', 'distinct:strict', Rule::in(OperationsExports::COLUMNS)],
        ]);
        $filters = $this->validated($input['filters'], $this->rules($projection));

        return response()->json($this->exports->enqueue($actor, $projection, $team, $filters, $input['columns'] ?? null), 202);
    }

    public function status(Request $request): JsonResponse
    {
        return response()->json($this->exports->status($this->access->actor($request), $this->projection($request), $this->team($request), (string) $request->route('id')));
    }

    public function download(Request $request): Response
    {
        $projection = $this->projection($request);
        $csv = $this->exports->download($this->access->actor($request), $projection, $this->team($request), (string) $request->route('id'));

        return response($csv, 200, ['Content-Type' => 'text/csv; charset=UTF-8', 'Content-Disposition' => 'attachment; filename="'.$projection.'.csv"', 'Cache-Control' => 'no-store, private', 'X-Content-Type-Options' => 'nosniff']);
    }

    private function projection(Request $request): string
    {
        $projection = $request->route('projection');
        abort_unless(in_array($projection, ['activity', 'audit'], true), 404);

        return (string) $projection;
    }

    private function consoleTeam(Request $request): bool
    {
        $consoleTeam = str_starts_with((string) $request->route()->uri(), 'api/v1/teams/{team}/operations/');
        abort_if($consoleTeam && ! $this->access->teamsInstalled(), 404);

        return $consoleTeam;
    }

    private function team(Request $request): ?string
    {
        $team = $request->route('team');

        return is_string($team) ? $team : null;
    }

    private function rangeRules(): array
    {
        return [
            'module' => ['sometimes', 'required', Rule::in(['all', ...array_keys(OperationEvents::MODULES)])],
            'scope' => ['sometimes', 'required', 'string', 'max:36'],
            'from' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'required', 'date_format:Y-m-d'],
        ];
    }

    private function rules(string $projection, bool $paginated = false): array
    {
        return [
            ...$this->rangeRules(),
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'action' => ['sometimes', 'required', Rule::in(['all', ...array_column(OperationEvents::actions($projection), 'key')])],
            'outcome' => ['sometimes', 'required', Rule::in($projection === 'activity' ? ['all', 'succeeded', 'failed', 'queued', 'cancelled'] : ['all'])],
            'direction' => ['sometimes', 'required', 'in:asc,desc'],
            'actor_kind' => ['sometimes', 'required', Rule::in(OperationsLogSearch::ACTORS)],
            'target_type' => ['sometimes', 'required', Rule::in(OperationsLogSearch::TARGETS)],
            'event_ref' => ['sometimes', 'required', 'string', 'max:80', 'regex:/\A[a-z_]+:[A-Za-z0-9-]+\z/'],
            ...($paginated && $projection === 'audit' ? ['changed_key' => ['sometimes', 'required', Rule::in(OperationsLogSearch::keys())]] : []),
            ...($paginated ? ['page' => ['sometimes', 'integer', 'min:1', 'max:10000'], 'per_page' => ['sometimes', 'integer', 'in:20,50,100']] : []),
        ];
    }

    private function validated(array $input, array $rules): array
    {
        $fields = array_filter(array_keys($rules), fn (string $key) => ! str_contains($key, '.'));
        if (array_diff(array_keys($input), $fields) !== []) {
            throw ValidationException::withMessages(['request' => ['Unexpected operation fields.']]);
        }

        return Validator::make($input, $rules)->validate();
    }
}
