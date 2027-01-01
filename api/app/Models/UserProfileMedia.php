<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string|null $avatar_revision
 * @property string|null $avatar_image
 * @property string|null $cover_revision
 * @property string|null $cover_image
 * @property string|null $cover_template
 */
#[Fillable(['user_id', 'avatar_revision', 'avatar_image', 'avatar_created_at', 'avatar_updated_at', 'cover_revision', 'cover_image', 'cover_template', 'cover_created_at', 'cover_updated_at'])]
#[Hidden(['avatar_image', 'cover_image'])]
final class UserProfileMedia extends Model
{
    protected $table = 'user_profile_media';

    protected $primaryKey = 'user_id';

    protected $keyType = 'string';

    public $incrementing = false;

    public $timestamps = false;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'avatar_created_at' => 'immutable_datetime',
            'avatar_updated_at' => 'immutable_datetime',
            'cover_created_at' => 'immutable_datetime',
            'cover_updated_at' => 'immutable_datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
