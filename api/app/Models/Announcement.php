<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $id
 * @property string $title
 * @property string $scope_kind
 * @property int $publish_generation
 */
final class Announcement extends Model
{
    use HasUuids;

    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'revision' => 'integer',
            'publish_generation' => 'integer',
            'publish_eligible_count' => 'integer',
            'publish_inbox_count' => 'integer',
            'expiry_days' => 'integer',
            'pinned' => 'boolean',
            'pinned_until' => 'immutable_datetime',
            'notify_recipients' => 'boolean',
            'notify_email' => 'boolean',
            'published_revision' => 'integer',
            'published_at' => 'immutable_datetime',
            'expires_at' => 'immutable_datetime',
            'archived_revision' => 'integer',
            'archived_at' => 'immutable_datetime',
            'schedule_scheduled_at' => 'immutable_datetime',
            'schedule_actor_access_revision' => 'integer',
            'schedule_policy_version' => 'integer',
            'schedule_scheduled_revision' => 'integer',
            'schedule_created_at' => 'immutable_datetime',
            'schedule_updated_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return BelongsTo<User, $this> */
    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
