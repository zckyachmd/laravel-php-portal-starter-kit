<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $template
 * @property string $revision
 * @property string|null $image
 */
#[Fillable(['user_id', 'template', 'revision', 'image'])]
#[Hidden(['image'])]
final class UserProfileCover extends Model
{
    protected $primaryKey = 'user_id';

    public $incrementing = false;
}
