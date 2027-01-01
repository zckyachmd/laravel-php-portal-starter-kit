<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property CarbonImmutable $started_at
 * @property CarbonImmutable|null $finished_at
 */
#[Hidden(['id', 'delivery_id', 'delivery'])]
final class MailDeliveryAttempt extends Model
{
    use HasUuids;

    public $timestamps = false;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'number' => 'integer',
            'started_at' => 'immutable_datetime',
            'finished_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<MailDelivery, $this> */
    public function delivery(): BelongsTo
    {
        return $this->belongsTo(MailDelivery::class);
    }

    /** @return array{number:int, state:string, started_at:string, finished_at:?string, failure_code:?string} */
    public function monitorProjection(): array
    {
        return [
            'number' => $this->number,
            'state' => $this->state,
            'started_at' => $this->started_at->toIso8601String(),
            'finished_at' => $this->finished_at?->toIso8601String(),
            'failure_code' => $this->failure_code,
        ];
    }
}
