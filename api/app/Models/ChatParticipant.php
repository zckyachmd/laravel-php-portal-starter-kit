<?php

namespace App\Models;

use App\Enums\Installation\TeamsMode;
use App\Support\Chat\Admission\ChatParticipantIdentity;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Persistence identity only; never use model hydration as current Chat authorization. */
#[Hidden(['team_id', 'membership_id', 'user_id', 'admitted_access_revision', 'admitted_auth_policy_version', 'admitted_chat_policy_version', 'admitted_security_version', 'conversation', 'space', 'messages'])]
final class ChatParticipant extends Model
{
    use HasUuids;

    protected $table = 'chat_conversation_participants';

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

    /** @return BelongsTo<ChatConversation, $this> */
    public function conversation(): BelongsTo
    {
        return $this->belongsTo(ChatConversation::class, 'conversation_id');
    }

    /** @return HasMany<ChatMessage, $this> */
    public function messages(): HasMany
    {
        return $this->hasMany(ChatMessage::class, 'author_participant_id');
    }

    /** @param Builder<self> $query */
    public function scopeInConversation(Builder $query, string $conversationId): void
    {
        $query->where('conversation_id', $conversationId);
    }

    /** @param Builder<self> $query */
    public function scopeForIdentity(Builder $query, ChatParticipantIdentity $identity): void
    {
        if ($identity->scope->mode === TeamsMode::TeamWorkspace) {
            $query->where('team_id', $identity->scope->teamId)->where('membership_id', $identity->id);
        } else {
            $query->where('user_id', $identity->id);
        }
    }
}
