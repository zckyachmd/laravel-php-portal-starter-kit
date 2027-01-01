<?php

namespace App\Services\Audit;

use App\Models\User;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;

final class WorkflowActivity
{
    public function __construct(private readonly ActivityRecorder $recorder) {}

    public function admission(string $resource, string $id, ?User $actor, string $event, int $revision, ?DateTimeInterface $occurredAt = null): void
    {
        if ($resource === 'default_access') {
            $this->recorder->record('default_access', $event, null, 'users', 'policy', revision: $revision, targetRef: $id, occurredAt: $occurredAt);

            return;
        }
        [$source, $table] = match ($resource) {
            'invitation' => ['invitation', 'invitations'],
            'access_request' => ['request', 'access_requests'],
            default => throw new LogicException('Unregistered admission evidence source.'),
        };
        $row = DB::table($table)->useWritePdo()->where('id', $id)->first(['scope', 'team_id']);
        throw_unless($row !== null && ($row->scope === 'app' && $row->team_id === null || $row->scope === 'team' && is_string($row->team_id) && Str::isUuid($row->team_id)), LogicException::class, 'Admission evidence scope unavailable.');
        $this->recorder->record($source, $event, $actor, $row->scope === 'team' ? 'teams' : 'users', $source, teamId: $row->team_id, revision: $revision, targetRef: $id, occurredAt: $occurredAt);
    }

    public function announcement(User $actor, string $id, ?string $teamId, string $event, int $revision): void
    {
        $this->recorder->record('news', $event, $actor, 'news', 'announcement', teamId: $teamId, revision: $revision, targetRef: $id);
    }

    public function directoryExport(User $actor, string $event, string $format, int $count): void
    {
        $this->recorder->record('directory_export', $event, $actor, 'users', 'export', changes: ['export.rows' => ['before' => null, 'after' => (string) $count]], properties: ['format' => $format, 'row_count' => $count]);
    }

    public function operationsExport(string $id, ?User $actor, string $scope, string $event, string $format, ?int $count): void
    {
        $this->recorder->record('operations_export', $event, $actor, 'logs', 'export', teamId: Str::isUuid($scope) ? $scope : null, properties: ['format' => $format, 'row_count' => $count], targetRef: $id);
    }
}
