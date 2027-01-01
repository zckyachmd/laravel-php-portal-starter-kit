<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Hidden(['encrypted_filters', 'encrypted_csv', 'encrypted_xlsx'])]
final class OperationExport extends Model
{
    use HasUuids;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'row_count' => 'integer',
            'publish_generation' => 'integer',
            'actor_access_revision' => 'integer',
            'expires_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_user_id');
    }

    /**
     * Identity relation only: generation and current actor authority are still
     * verified by the reader export query under the existing mutation fence.
     *
     * @return BelongsTo<Announcement, $this>
     */
    public function announcement(): BelongsTo
    {
        return $this->belongsTo(Announcement::class);
    }

    /** @param Builder<self> $query */
    public function scopeOwnedBy(Builder $query, User $actor): void
    {
        $query->where('actor_user_id', $actor->getKey());
    }

    /** @param Builder<self> $query */
    public function scopeUnexpired(Builder $query): void
    {
        $query->where('expires_at', '>', now());
    }

    /** @param Builder<self> $query */
    public function scopeProcessing(Builder $query): void
    {
        $query->whereIn('state', ['queued', 'generating']);
    }
}
