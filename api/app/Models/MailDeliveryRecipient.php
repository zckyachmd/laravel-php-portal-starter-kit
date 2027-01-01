<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Hidden(['id', 'delivery_id', 'kind', 'encrypted_address', 'masked_address', 'created_at', 'delivery'])]
final class MailDeliveryRecipient extends Model
{
    use HasUuids;

    public const UPDATED_AT = null;

    public const MONITOR_KINDS = ['to', 'cc'];

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['created_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<MailDelivery, $this> */
    public function delivery(): BelongsTo
    {
        return $this->belongsTo(MailDelivery::class);
    }

    /** @param Builder<self> $query */
    public function scopeToAndCc(Builder $query): void
    {
        $query->whereIn('kind', self::MONITOR_KINDS);
    }

    /** @return array{id:string, masked_address:string} */
    public function maskedProjection(): array
    {
        // Even masked recipient identity is disclosed only by an authorized, scoped read.
        return ['id' => $this->id, 'masked_address' => $this->masked_address];
    }
}
