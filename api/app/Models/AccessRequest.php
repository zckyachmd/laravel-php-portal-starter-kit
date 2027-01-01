<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Permission\Models\Role;

/**
 * @property string $id
 * @property string $user_id
 * @property string $scope
 * @property string|null $team_id
 * @property int|null $app_role_id
 * @property string|null $team_role_id
 * @property string $state
 * @property int $version
 * @property string|null $request_reason
 * @property string|null $review_reason
 */
final class AccessRequest extends Model
{
    use HasUuids;

    protected $hidden = ['request_reason', 'review_reason'];

    protected function casts(): array
    {
        return [
            'version' => 'integer',
            'resolved_at' => 'immutable_datetime',
        ];
    }

    /** @param Builder<self> $query */
    public function scopeForAudience(Builder $query, ?string $teamId): void
    {
        $query->where($this->qualifyColumn('scope'), $teamId === null ? 'app' : 'team')
            ->where($this->qualifyColumn('team_id'), $teamId);
    }

    /** @return BelongsTo<User, $this> */
    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /** @return BelongsTo<User, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by_user_id');
    }

    /** @return BelongsTo<Role, $this> */
    public function appRole(): BelongsTo
    {
        return $this->belongsTo(Role::class, 'app_role_id');
    }

    /** Identity only; persisted composite FK also constrains team_id.
     * @return BelongsTo<TeamRole, $this>
     */
    public function teamRole(): BelongsTo
    {
        return $this->belongsTo(TeamRole::class, 'team_role_id');
    }

    /** @return BelongsTo<Team, $this> */
    public function team(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'team_id');
    }
}
