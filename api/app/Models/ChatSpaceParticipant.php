<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Persistence identity only; never use model hydration as current Chat authorization. */
#[Hidden(['team_id', 'membership_id', 'user_id', 'admitted_access_revision', 'admitted_auth_policy_version', 'admitted_chat_policy_version', 'admitted_security_version', 'conversation', 'space', 'messages'])]
final class ChatSpaceParticipant extends Model
{
    use HasUuids;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'epoch' => 'integer',
            'joined_after_sequence' => 'integer',
            'last_read_sequence' => 'integer',
            'admitted_access_revision' => 'integer',
            'admitted_auth_policy_version' => 'integer',
            'admitted_chat_policy_version' => 'integer',
            'admitted_security_version' => 'integer',
            'muted' => 'boolean',
            'joined_at' => 'immutable_datetime',
            'left_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<ChatSpace, $this> */
    public function space(): BelongsTo
    {
        return $this->belongsTo(ChatSpace::class, 'space_id');
    }

    /** @return HasMany<ChatSpaceMessage, $this> */
    public function messages(): HasMany
    {
        return $this->hasMany(ChatSpaceMessage::class, 'author_participant_id');
    }

    /** @param Builder<self> $query */
    public function scopeForTeamMember(Builder $query, string $teamId, string $spaceId, string $membershipId): void
    {
        $query->where('team_id', $teamId)->where('space_id', $spaceId)->where('membership_id', $membershipId);
    }
}
