<?php

namespace App\Services\Audit;

use App\Models\Activity;
use App\Models\User;
use App\Services\Operations\OperationEvents;
use DateTimeInterface;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use LogicException;
use Spatie\Activitylog\Actions\LogActivityAction;

final class ActivityRecorder
{
    /**
     * Record explicitly curated evidence in the caller's existing transaction.
     * The caller must not supply raw request data or serialized models.
     *
     * @param  array<string,mixed>  $changes
     * @param  array<string,mixed>  $properties
     */
    public function record(string $source, string $event, ?User $actor, string $module, string $targetType, ?string $subjectType = null, ?string $subjectId = null, ?string $teamId = null, ?int $revision = null, ?string $revisionDomain = null, array $changes = [], array $properties = [], ?string $reason = null, ?string $targetRef = null, ?DateTimeInterface $occurredAt = null): Activity
    {
        $definition = OperationEvents::EVENTS[$source][$event] ?? null;
        throw_unless($definition !== null, LogicException::class, 'Unregistered activity event.');
        throw_unless(DB::transactionLevel() > 0, LogicException::class, 'Evidence must be recorded in its mutation transaction.');
        throw_unless(config('activitylog.enabled') === true && config('activitylog.buffer.enabled') === false, LogicException::class, 'Mandatory activity recording is unavailable.');
        if ($reason !== null && $reason !== '') {
            $properties['reason_ciphertext'] = Crypt::encryptString($reason);
        }

        $activity = new Activity;
        $activity->forceFill([
            'log_name' => $source,
            'event' => $event,
            'module' => $module,
            'target_type' => $targetType,
            'target_ref' => $targetRef ?? $subjectId,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId,
            'causer_type' => $actor?->getMorphClass(),
            'causer_id' => $actor?->getKey(),
            'scope_team_id' => $teamId,
            'actor_kind' => $actor === null ? 'system' : 'account',
            'outcome' => $definition[1],
            'revision' => $revision,
            'revision_domain' => $revisionDomain,
            'activity_visible' => $definition[2],
            'audit_visible' => $definition[3],
            'attribute_changes' => collect($changes),
            'properties' => collect($properties),
        ]);
        if ($occurredAt !== null) {
            $activity->setCreatedAt($occurredAt);
            $activity->setUpdatedAt($occurredAt);
        }
        app(LogActivityAction::class)->execute($activity, $definition[0]);
        throw_unless($activity->exists && $activity->getKey() !== null, LogicException::class, 'Mandatory activity evidence was not persisted.');

        return $activity;
    }
}
