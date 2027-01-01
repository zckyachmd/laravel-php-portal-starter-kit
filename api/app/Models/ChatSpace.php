<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Persistence identity only; never use model hydration as current Chat authorization. */
#[Hidden(['encrypted_name', 'name_key_version', 'channel_name_index', 'created_by_membership_id', 'created_by_user_id', 'participants', 'messages'])]
final class ChatSpace extends Model
{
    use HasUuids;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'roster_version' => 'integer',
            'last_sequence' => 'integer',
            'archived_at' => 'immutable_datetime',
        ];
    }

    /** @return HasMany<ChatSpaceParticipant, $this> */
    public function participants(): HasMany
    {
        return $this->hasMany(ChatSpaceParticipant::class, 'space_id');
    }

    /** @return HasMany<ChatSpaceMessage, $this> */
    public function messages(): HasMany
    {
        return $this->hasMany(ChatSpaceMessage::class, 'space_id');
    }

    /** @param Builder<self> $query */
    public function scopeActive(Builder $query): void
    {
        $query->whereNull('archived_at');
    }

    /** @param Builder<self> $query */
    public function scopeInTeam(Builder $query, string $teamId): void
    {
        $query->where('team_id', $teamId);
    }
}
