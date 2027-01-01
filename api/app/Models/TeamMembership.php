<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property string $id
 * @property string $team_id
 * @property string $user_id
 * @property bool $active
 * @property bool $team_admin
 */
#[Fillable(['team_id', 'user_id', 'active', 'team_admin'])]
final class TeamMembership extends Model
{
    use HasUuids;

    /** @return BelongsTo<Team, $this> */
    public function team(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'team_id');
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /** Identity only, not current effective permission.
     * @return HasMany<TeamRoleAssignment, $this>
     */
    public function roleAssignments(): HasMany
    {
        return $this->hasMany(TeamRoleAssignment::class, 'membership_id');
    }

    protected function casts(): array
    {
        return ['active' => 'boolean', 'team_admin' => 'boolean'];
    }
}
