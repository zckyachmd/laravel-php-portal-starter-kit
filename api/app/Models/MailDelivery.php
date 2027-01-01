<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property CarbonImmutable $preview_expires_at
 * @property CarbonImmutable|null $requested_at
 */
#[Hidden(['source_reference', 'source_generation', 'account_id', 'subject', 'preview_html', 'preview_text', 'template_hash', 'claim_by', 'expires_at', 'preview_expires_at', 'accepted_at', 'requested_at', 'recipients', 'attempts'])]
final class MailDelivery extends Model
{
    use HasUuids;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'attempt_count' => 'integer',
            'source_generation' => 'integer',
            'claim_by' => 'immutable_datetime',
            'expires_at' => 'immutable_datetime',
            'preview_expires_at' => 'immutable_datetime',
            'accepted_at' => 'immutable_datetime',
            'requested_at' => 'immutable_datetime',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    /** @return HasMany<MailDeliveryRecipient, $this> */
    public function recipients(): HasMany
    {
        return $this->hasMany(MailDeliveryRecipient::class, 'delivery_id');
    }

    /** @return HasMany<MailDeliveryAttempt, $this> */
    public function attempts(): HasMany
    {
        return $this->hasMany(MailDeliveryAttempt::class, 'delivery_id');
    }

    /** @param Builder<self> $query */
    public function scopeUnexpired(Builder $query): void
    {
        $query->where('expires_at', '>', now());
    }

    /** @param Builder<self> $query */
    public function scopeMonitorVisible(Builder $query): void
    {
        // BCC-only intents cannot appear in ordinary monitor reads. Actor permissions
        // and BCC/reveal policy remain with MailDeliveryMonitorAccess and the caller.
        $query->unexpired()->whereHas('recipients', fn (Builder $recipients) => $recipients->whereIn('kind', MailDeliveryRecipient::MONITOR_KINDS));
    }

    public function previewAvailable(): bool
    {
        return now()->lt($this->preview_expires_at)
            && is_string($this->preview_html) && is_string($this->preview_text);
    }

    /** @return array{id:string, source:string, subject:?string, state:string, attempt_count:int, created_at:string, updated_at:string} */
    public function monitorSummary(): array
    {
        return [
            'id' => $this->id,
            'source' => $this->source,
            'subject' => $this->subject,
            'state' => $this->state,
            'attempt_count' => $this->attempt_count,
            'created_at' => Carbon::parse($this->created_at)->toIso8601String(),
            'updated_at' => Carbon::parse($this->updated_at)->toIso8601String(),
        ];
    }
}
