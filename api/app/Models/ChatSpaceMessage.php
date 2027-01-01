<?php

namespace App\Models;

use DateTimeInterface;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Persistence identity only; never use model hydration as current Chat authorization. */
#[Hidden(['encrypted_body', 'body_key_version', 'client_operation_id', 'author_epoch', 'author_participant_id', 'conversation', 'space', 'author'])]
final class ChatSpaceMessage extends Model
{
    use HasUuids;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'author_epoch' => 'integer',
            'sequence' => 'integer',
            'version' => 'integer',
            'edited_at' => 'immutable_datetime',
            'deleted_at' => 'immutable_datetime',
            'expires_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<ChatSpace, $this> */
    public function space(): BelongsTo
    {
        return $this->belongsTo(ChatSpace::class, 'space_id');
    }

    /** @return BelongsTo<ChatSpaceParticipant, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(ChatSpaceParticipant::class, 'author_participant_id');
    }

    /** @param Builder<self> $query */
    public function scopeExpiredAt(Builder $query, DateTimeInterface $cutoff): void
    {
        $query->where('expires_at', '<=', $cutoff);
    }
}
