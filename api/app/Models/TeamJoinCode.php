<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class TeamJoinCode extends Model
{
    use HasUuids;

    protected $hidden = ['token_digest', 'eligibility', 'revocation_reason'];

    protected function casts(): array
    {
        return [
            'issuer_revision' => 'integer',
            'role_definition_version' => 'integer',
            'invitation_epoch' => 'integer',
            'generation' => 'integer',
            'version' => 'integer',
            'join_limit' => 'integer',
            'used_count' => 'integer',
            'issuer_workspace' => 'boolean',
            'eligibility' => 'array',
            'expires_at' => 'immutable_datetime',
            'revoked_at' => 'immutable_datetime',
            'invalidated_at' => 'immutable_datetime',
        ];
    }

    /** @param Builder<self> $query */
    public function scopeForTeam(Builder $query, string $teamId): void
    {
        $query->where($this->qualifyColumn('team_id'), $teamId);
    }

    /** @return BelongsTo<User, $this> */
    public function issuer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'issuer_user_id');
    }

    /** @return BelongsTo<Team, $this> */
    public function team(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'team_id');
    }
}
