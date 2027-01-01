<?php

namespace App\Models;

use App\Enums\Notifications\AccountNoticeType;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $id
 * @property string $user_id
 * @property string $type
 * @property CarbonImmutable $created_at
 * @property CarbonImmutable|null $read_at
 */
final class AccountNotice extends Model
{
    use HasUuids;

    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return ['created_at' => 'immutable_datetime', 'read_at' => 'immutable_datetime'];
    }

    /** @param Builder<self> $query */
    public function scopeVisibleInBell(Builder $query): void
    {
        $query->whereIn('type', array_column(AccountNoticeType::cases(), 'value'))
            ->where('type', '!=', AccountNoticeType::ChatMessage->value);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
