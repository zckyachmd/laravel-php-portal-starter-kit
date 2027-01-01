<?php

namespace App\Models;

use App\Services\Chat\Spaces\DefaultTeamChannel;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property string $id
 * @property string $name
 * @property string $description
 * @property string|null $icon
 * @property bool $active
 * @property bool $access_requests_open
 * @property int $version
 */
#[Fillable(['name', 'description', 'icon', 'active', 'access_requests_open'])]
final class Team extends Model
{
    use HasUuids;

    protected static function booted(): void
    {
        self::created(fn (Team $team) => DefaultTeamChannel::ensure($team));
        self::updated(function (Team $team): void {
            if ($team->wasChanged('active') && $team->active) {
                DefaultTeamChannel::ensure($team);
            }
        });
    }

    /** @return HasMany<TeamMembership, $this> */
    public function memberships(): HasMany
    {
        return $this->hasMany(TeamMembership::class, 'team_id');
    }

    /** @return HasMany<TeamRole, $this> */
    public function roles(): HasMany
    {
        return $this->hasMany(TeamRole::class, 'team_id');
    }

    /** @return HasMany<Invitation, $this> */
    public function invitations(): HasMany
    {
        return $this->hasMany(Invitation::class, 'team_id');
    }

    /** @return HasMany<AccessRequest, $this> */
    public function accessRequests(): HasMany
    {
        return $this->hasMany(AccessRequest::class, 'team_id');
    }

    /** @return HasMany<TeamJoinCode, $this> */
    public function joinCodes(): HasMany
    {
        return $this->hasMany(TeamJoinCode::class, 'team_id');
    }

    protected function casts(): array
    {
        return ['active' => 'boolean', 'access_requests_open' => 'boolean', 'version' => 'integer'];
    }
}
