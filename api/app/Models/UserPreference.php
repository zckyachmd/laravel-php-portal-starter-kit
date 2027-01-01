<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Hidden(['notice_version', 'export_push_enabled', 'news_push_enabled', 'chat_push_enabled', 'news_email_enabled', 'news_email_version', 'notice_created_at', 'notice_updated_at', 'personal_present'])]
#[Fillable(['locale', 'timezone', 'appearance'])]
class UserPreference extends Model
{
    protected $primaryKey = 'user_id';

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var array<string, string|bool> */
    protected $attributes = [
        'personal_present' => true,
        'locale' => 'en',
        'timezone' => 'Asia/Jakarta',
        'appearance' => 'system',
    ];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
