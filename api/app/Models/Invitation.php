<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class Invitation extends Model
{
    use HasUuids;

    protected $hidden = ['token_digest', 'recipient_email', 'resolution_reason'];

    protected function casts(): array
    {
        return [
            'version' => 'integer',
            'generation' => 'integer',
            'role_version' => 'integer',
            'invitation_epoch' => 'integer',
            'delivery_attempts' => 'integer',
            'sent_at' => 'immutable_datetime',
            'expires_at' => 'immutable_datetime',
            'accepted_at' => 'immutable_datetime',
            'resolved_at' => 'immutable_datetime',
            'issuer_workspace' => 'boolean',
        ];
    }

    /** @param Builder<self> $query */
    public function scopeForAudience(Builder $query, ?string $teamId): void
    {
        $query->where($this->qualifyColumn('scope'), $teamId === null ? 'app' : 'team')
            ->where($this->qualifyColumn('team_id'), $teamId);
    }

    /** @return BelongsTo<User, $this> */
    public function issuer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'issuer_user_id');
    }

    /** @return BelongsTo<User, $this> */
    public function recipient(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recipient_user_id');
    }

    /** @return BelongsTo<Team, $this> */
    public function team(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'team_id');
    }
}
