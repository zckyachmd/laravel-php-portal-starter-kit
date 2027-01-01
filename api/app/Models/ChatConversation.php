<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Persistence identity only; never use model hydration as current Chat authorization. */
#[Hidden(['encrypted_name', 'name_key_version', 'channel_name_index', 'created_by_membership_id', 'created_by_user_id', 'direct_first_membership_id', 'direct_second_membership_id', 'direct_first_user_id', 'direct_second_user_id', 'participants', 'messages'])]
final class ChatConversation extends Model
{
    use HasUuids;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'version' => 'integer',
            'last_sequence' => 'integer',
            'archived_at' => 'immutable_datetime',
        ];
    }

    /** @return HasMany<ChatParticipant, $this> */
    public function participants(): HasMany
    {
        return $this->hasMany(ChatParticipant::class, 'conversation_id');
    }

    /** @return HasMany<ChatMessage, $this> */
    public function messages(): HasMany
    {
        return $this->hasMany(ChatMessage::class, 'conversation_id');
    }

    /** @param Builder<self> $query */
    public function scopeDirect(Builder $query): void
    {
        $query->where('kind', 'direct');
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
