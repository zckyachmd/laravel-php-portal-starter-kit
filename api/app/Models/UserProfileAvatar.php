<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $revision
 * @property string|null $image
 */
#[Fillable(['user_id', 'revision', 'image'])]
#[Hidden(['image'])]
final class UserProfileAvatar extends Model
{
    protected $primaryKey = 'user_id';

    public $incrementing = false;
}
