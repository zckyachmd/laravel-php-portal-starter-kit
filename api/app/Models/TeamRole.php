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
 * @property string $name
 * @property string $description
 * @property bool $active
 * @property int $version
 * @property int $definition_version
 */
#[Fillable(['team_id', 'name', 'description', 'active'])]
final class TeamRole extends Model
{
    use HasUuids;

    /** @return BelongsTo<Team, $this> */
    public function team(): BelongsTo
    {
        return $this->belongsTo(Team::class);
    }

    /** Identity only, not current effective permission.
     * @return HasMany<TeamRoleAssignment, $this>
     */
    public function assignments(): HasMany
    {
        return $this->hasMany(TeamRoleAssignment::class);
    }

    protected function casts(): array
    {
        return ['active' => 'boolean', 'version' => 'integer', 'definition_version' => 'integer'];
    }
}
