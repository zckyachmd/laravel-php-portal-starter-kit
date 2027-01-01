<?php

namespace App\Services\Operations;

use App\Models\Team;
use App\Models\User;
use App\Queries\Operations\OperationsLogQuery;
use App\Services\Auth\PortalSession;
use App\Services\Settings\RuntimeSettings;
use App\Services\Teams\TeamAccess;
use App\Settings\OperationsSettings;
use App\Support\CanonicalUserId;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use stdClass;

final class OperationsLogs
{
    public const AUDIT_DAYS = 365;

    public const ACTIVITY_DAYS = 90;

    public function __construct(private readonly OperationsAccess $access, private readonly OperationsLogQuery $events) {}

    /** @return array<string,mixed> */
    public function listing(User $actor, string $projection, ?string $workspace, array $filters, bool $consoleTeam = false): array
    {
        abort_unless($this->access->can($actor, $projection, $workspace, consoleTeam: $consoleTeam), 403);
        $query = $this->events->filtered($actor, $projection, $workspace, $filters, $consoleTeam);
        $perPage = (int) ($filters['per_page'] ?? 20);
        $total = $query->getCountForPagination();
        $page = $query->paginate($perPage, page: min((int) ($filters['page'] ?? 1), max(1, (int) ceil($total / $perPage))), total: $total);

        $detailByScope = [];

        return [
            'data' => array_map(function (stdClass $row) use ($actor, $projection, $workspace, $consoleTeam, &$detailByScope): array {
                $key = $row->scope_id ?? 'app';
                $canDetail = $detailByScope[$key] ??= $this->access->canEventDetail($actor, $projection, $workspace, $row->scope_id, $consoleTeam);

                return [...$this->present($row, $projection), 'can_detail' => $canDetail];
            }, $page->items()),
            'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $total,
            'can_export' => ! isset($filters['changed_key']) && $this->access->can($actor, $projection, $workspace, export: true, consoleTeam: $consoleTeam) && app(OperationsExports::class)->available(),
            'summary' => $workspace === null ? $this->summary($actor, $projection, $filters) : null,
            'filters' => ['modules' => OperationEvents::modules(), 'actions' => OperationEvents::actions($projection),
                'outcomes' => array_map(fn (string $key) => ['key' => $key, 'label' => ucfirst($key)], ['succeeded', 'failed', 'queued', 'cancelled']),
                'scopes' => $this->access->scopes($actor, $workspace, $projection)],
        ];
    }

    /** Aggregate the same authorized filtered event projection before pagination, neutralizing only its own facet.
     *
     * @return array{total:int,outcomes:?array{succeeded:int,failed:int,queued:int,cancelled:int},scopes:?array{app:int,team:int}}
     */
    private function summary(User $actor, string $projection, array $filters): array
    {
        if ($projection === 'activity') {
            $counts = $this->events->filtered($actor, $projection, null, [...$filters, 'outcome' => 'all'])
                ->reorder()->selectRaw('outcome, COUNT(*) AS aggregate')->groupBy('outcome')->pluck('aggregate', 'outcome');
            $outcomes = [
                'succeeded' => (int) ($counts['succeeded'] ?? 0), 'failed' => (int) ($counts['failed'] ?? 0),
                'queued' => (int) ($counts['queued'] ?? 0), 'cancelled' => (int) ($counts['cancelled'] ?? 0),
            ];

            return ['total' => array_sum($outcomes), 'outcomes' => $outcomes, 'scopes' => null];
        }
        $facet = "CASE WHEN scope_id IS NULL THEN 'app' ELSE 'team' END";
        $counts = $this->events->filtered($actor, $projection, null, isset($filters['changed_key']) ? $filters : [...$filters, 'scope' => 'all'])
            ->reorder()->selectRaw($facet.' AS facet, COUNT(*) AS aggregate')->groupByRaw($facet)->pluck('aggregate', 'facet');
        $scopes = ['app' => (int) ($counts['app'] ?? 0), 'team' => (int) ($counts['team'] ?? 0)];

        return ['total' => array_sum($scopes), 'outcomes' => null, 'scopes' => $scopes];
    }

    public static function visibilityDays(string $projection): int
    {
        $policy = app(RuntimeSettings::class)->read(OperationsSettings::class);

        return $projection === 'audit' ? $policy->audit_visibility_days : $policy->activity_visibility_days;
    }

    /** @return array<string,mixed> */
    public function detail(User $actor, string $projection, ?string $workspace, string $id, bool $consoleTeam = false): array
    {
        abort_unless($this->access->canDetail($actor, $projection, $workspace, $consoleTeam), 403);
        $days = self::visibilityDays($projection);
        $scope = $this->access->scope($actor, $workspace, 'all', $projection);
        $row = $this->events->query($projection, $scope, CarbonImmutable::now()->subDays($days), CarbonImmutable::now()->addSecond(), 'all', detail: true)->where('id', $id)->first();
        abort_unless($row !== null, 404);
        abort_unless($this->access->canEventDetail($actor, $projection, $workspace, $row->scope_id, $consoleTeam), 403);
        $audit = $projection === 'audit';
        $changes = $audit ? $this->changes($row) : [];

        return [...$this->present($row, $projection), 'can_detail' => true, 'changes' => $changes,
            'references' => $audit ? ['event_id' => $row->id, 'version' => $row->version === null ? null : (int) $row->version] : null,
            'details_available' => $audit && $changes !== [],
            ...$this->destinations($actor, $workspace, $row, $consoleTeam),
        ];
    }

    /** @return array{actor_destination:?array<string,string>,target_destination:?array<string,string>} */
    private function destinations(User $actor, ?string $workspace, stdClass $event, bool $consoleTeam = false): array
    {
        $scoped = $workspace !== null && ! $consoleTeam;
        $teamId = $event->scope_id;
        $team = $teamId !== null && $this->access->teamsInstalled()
            ? Team::query()->useWritePdo()->whereKey($teamId)->first() : null;
        $canViewMembers = $team !== null && app(TeamAccess::class)->capabilities($actor, $team, $scoped)['view_members'];
        $userDestination = function (?string $id) use ($actor, $teamId, $canViewMembers, $scoped): ?array {
            if (! CanonicalUserId::valid($id)) {
                return null;
            }
            if ($teamId !== null) {
                // The event's exact team member inspector is the only account destination.
                if (! $canViewMembers) {
                    return null;
                }
                $membership = DB::table('team_memberships')->useWritePdo()->where('team_id', $teamId)->where('user_id', $id)->value('id');

                return is_string($membership) ? ['kind' => 'team_member', 'team_id' => $teamId, 'membership_id' => $membership, 'context' => $scoped ? 'workspace' : 'app'] : null;
            }
            if ($scoped || ! in_array('users.view', app(PortalSession::class)->grantedCapabilities($actor), true)) {
                return null;
            }

            return ['kind' => 'user', 'user_id' => $id];
        };
        $actorDestination = $userDestination($event->linked_actor_id);
        $targetDestination = $userDestination($event->linked_target_user_id);
        if ($team !== null && $event->linked_target_team_id === $teamId
            && app(TeamAccess::class)->capabilities($actor, $team, $scoped)['view']) {
            $targetDestination = ['kind' => 'team', 'team_id' => $teamId, 'context' => $scoped ? 'workspace' : 'app'];
        }

        return ['actor_destination' => $actorDestination, 'target_destination' => $targetDestination];
    }

    /** @return array<string,mixed> */
    public function present(stdClass $row, string $projection): array
    {
        return [
            'id' => $row->id, 'time' => CarbonImmutable::parse($row->event_time, 'UTC')->utc()->toIso8601String(),
            'module' => $row->module, 'action' => $row->action, 'action_label' => $row->action_label,
            'target' => ['type' => $row->target_type, 'label' => $this->label($row->target_label)],
            'actor' => ['kind' => $row->actor_kind, 'label' => $this->label($row->actor_label)],
            'scope' => ['kind' => $row->scope_id === null ? 'app' : 'team', 'id' => $row->scope_id, 'label' => $this->label($row->scope_label)],
            'outcome' => $projection === 'activity' ? $row->outcome : null,
        ];
    }

    private function label(string $value): string
    {
        return mb_substr(trim((string) preg_replace('/[\x00-\x1f\x7f]/u', ' ', $value)), 0, 160);
    }

    /** @return list<array{field:string,before:?string,after:?string}> */
    private function changes(stdClass $event): array
    {
        $raw = $event->attribute_changes;
        if (! is_string($raw) || ! is_array($decoded = json_decode($raw, true, 16))) {
            return [];
        }
        $labels = [
            'role.name' => 'Name changed', 'role.description' => 'Description changed',
            'permissions.added' => 'Permissions added', 'permissions.removed' => 'Permissions removed',
            'team.icon' => 'Team icon', 'team.admin' => 'Team administrator', 'team.assigned_roles' => 'Assigned roles',
            'team.access_requests_open' => 'Access requests', 'export.rows' => 'Rows exported',
        ];
        foreach ([...OperationsLogSearch::SETTINGS_BOOLEAN, ...OperationsLogSearch::SETTINGS_INTEGER, ...OperationsLogSearch::APP_BOOLEAN, ...OperationsLogSearch::ACCESS_BOOLEAN] as $field) {
            $labels['settings.'.$field] = ucfirst(str_replace('_', ' ', $field));
        }
        foreach (['name', 'tagline', 'support_email', 'support_phone', 'default_locale', 'default_timezone', 'default_appearance', 'brand', 'palette'] as $field) {
            $labels['application.'.$field] = ucfirst(str_replace('_', ' ', $field)).' changed';
        }
        $items = [];
        foreach ($labels as $key => $label) {
            $change = $decoded[$key] ?? null;
            if (! is_array($change) || ! array_key_exists('before', $change) || ! array_key_exists('after', $change)
                || ($change['before'] !== null && ! is_string($change['before'])) || ($change['after'] !== null && ! is_string($change['after']))
                || $change['before'] === $change['after']) {
                continue;
            }
            $items[] = ['field' => $label, 'before' => $change['before'], 'after' => $change['after']];
        }

        return $items;
    }
}
