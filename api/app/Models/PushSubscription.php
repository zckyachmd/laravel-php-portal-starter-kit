<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $id
 * @property string $user_id
 * @property string $session_binding
 * @property string $endpoint_hash
 * @property string $encrypted_subscription
 * @property string $credential_proof
 * @property int $access_revision
 * @property int $authentication_version
 * @property string $vapid_key_hash
 * @property CarbonImmutable $expires_at
 */
final class PushSubscription extends Model
{
    use HasUuids;

    protected $hidden = [
        'session_binding',
        'endpoint_hash',
        'encrypted_subscription',
        'credential_proof',
        'access_revision',
        'authentication_version',
        'vapid_key_hash',
    ];

    protected function casts(): array
    {
        return [
            'access_revision' => 'integer',
            'authentication_version' => 'integer',
            'expires_at' => 'immutable_datetime',
        ];
    }

    /** @param Builder<self> $query */
    public function scopeBoundToSession(Builder $query, string $binding): void
    {
        $query->where('session_binding', $binding);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
