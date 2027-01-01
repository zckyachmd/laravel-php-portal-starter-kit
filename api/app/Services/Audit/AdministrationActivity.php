<?php

namespace App\Services\Audit;

use App\Models\Team;
use App\Models\TeamMembership;
use App\Models\TeamRole;
use App\Models\User;
use App\Services\Access\PermissionCatalog;
use App\Services\Access\RuntimePermissionCatalog;
use App\Support\TeamIcon;
use Spatie\Permission\Models\Role;

final class AdministrationActivity
{
    public function __construct(private readonly ActivityRecorder $recorder) {}

    public function account(User $actor, string $event): void
    {
        $this->recorder->record('account', $event, $actor, 'account', 'account', User::class, (string) $actor->getKey());
    }

    public function user(User $actor, User $target, string $event, string $reason): void
    {
        $this->recorder->record('user', $event, $actor, 'users', 'account', User::class, (string) $target->getKey(), reason: $reason);
    }

    /** Only the approved fields needed by the audit projection are retained. */
    public function role(?User $actor, int $roleId, string $event, ?array $before, array $after, int $revision): void
    {
        $before ??= [];
        $changes = $this->permissions($before['permissions'] ?? [], $after['permissions'] ?? [], array_keys(PermissionCatalog::global() + RuntimePermissionCatalog::global()));
        foreach (['name', 'description'] as $field) {
            if (array_key_exists($field, $before) && array_key_exists($field, $after) && $before[$field] !== $after[$field] && ($field !== 'name' || isset($before[$field], $after[$field]))) {
                $changes['role.'.$field] = ['before' => null, 'after' => 'Changed'];
            }
        }
        $properties = [];
        $target = $after['target_user_id'] ?? $before['target_user_id'] ?? null;
        if (is_string($target) || is_int($target)) {
            $properties['target_user_id'] = (string) $target;
        }
        if ($actor === null) {
            $properties['actor_origin'] = 'installer';
        }
        $this->recorder->record('role', $event, $actor, 'roles', 'role', Role::class, (string) $roleId, revision: $revision, changes: $changes, properties: $properties);
    }

    /**
     * Team revision controls both history and registration-default eligibility.
     * Store only explicit audit changes and typed references, not raw details.
     */
    public function team(Team $team, User $actor, string $event, ?string $targetId, int $revision, array $details): void
    {
        $targetType = match (true) {
            str_starts_with($event, 'member.'), in_array($event, ['join_code.redeemed', 'access_request_approved', 'invitation_accepted'], true) => 'member',
            str_starts_with($event, 'join_code.') => 'join_code',
            str_starts_with($event, 'role.') => 'role',
            default => 'team',
        };
        $subjectType = match ($targetType) {
            'member' => in_array($event, ['member.reset_email_queued', 'member.reset_email_sent'], true) ? null : TeamMembership::class,
            'role' => TeamRole::class,
            'team' => Team::class,
            default => null,
        };
        $changes = $this->permissions($details['previous_permissions'] ?? [], $details['permissions'] ?? [], array_keys(PermissionCatalog::team() + RuntimePermissionCatalog::team()));
        if ($event === 'team.created') {
            $this->change($changes, 'team.icon', null, TeamIcon::normalize($details['icon'] ?? null));
        } elseif ($event === 'team.updated' && is_array($details['before'] ?? null) && is_array($details['after'] ?? null)) {
            $this->change($changes, 'team.icon', TeamIcon::normalize($details['before']['icon'] ?? null), TeamIcon::normalize($details['after']['icon'] ?? null));
        }
        if (is_bool($details['team_admin'] ?? null)) {
            $this->change($changes, 'team.admin', null, $details['team_admin'] ? 'Enabled' : 'Disabled');
        }
        if (is_array($details['role_ids'] ?? null)) {
            $this->change($changes, 'team.assigned_roles', is_array($details['previous_role_ids'] ?? null) ? (string) count($details['previous_role_ids']) : null, (string) count($details['role_ids']));
        }
        if (is_bool($details['before']['access_requests_open'] ?? null) && is_bool($details['after']['access_requests_open'] ?? null)) {
            $this->change($changes, 'team.access_requests_open', $details['before']['access_requests_open'] ? 'Enabled' : 'Disabled', $details['after']['access_requests_open'] ? 'Enabled' : 'Disabled');
        }
        $properties = [];
        if (($details['actor_kind'] ?? null) === 'installer') {
            $properties['actor_origin'] = 'installer';
        }
        if (is_string($details['initial_admin_membership_id'] ?? null)) {
            $properties['initial_admin_membership_id'] = $details['initial_admin_membership_id'];
        }
        if (($details['reason_recorded'] ?? false) === true) {
            $properties['reason_recorded'] = true;
        }
        $this->recorder->record('team', $event, $actor, 'teams', $targetType, $subjectType, $subjectType === null ? null : $targetId, (string) $team->getKey(), $revision, changes: $changes, properties: $properties, reason: is_string($details['reason'] ?? null) ? $details['reason'] : null, targetRef: $targetId);
    }

    private function permissions(mixed $before, mixed $after, array $allowed): array
    {
        if (! is_array($before) || ! is_array($after)) {
            return [];
        }
        $old = array_values(array_intersect($allowed, array_filter($before, 'is_string')));
        $new = array_values(array_intersect($allowed, array_filter($after, 'is_string')));
        $changes = [];
        $added = array_values(array_diff($new, $old));
        $removed = array_values(array_diff($old, $new));
        $this->change($changes, 'permissions.added', null, $added === [] ? null : implode(', ', $added));
        $this->change($changes, 'permissions.removed', $removed === [] ? null : implode(', ', $removed), null);

        return $changes;
    }

    private function change(array &$changes, string $key, ?string $before, ?string $after): void
    {
        if ($before !== $after) {
            $changes[$key] = ['before' => $before, 'after' => $after];
        }
    }
}
