<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['locale', 'timezone', 'appearance'])]
class UserPreference extends Model
{
    protected $primaryKey = 'user_id';

    public $incrementing = false;

    /** @var array<string, string> */
    protected $attributes = [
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
