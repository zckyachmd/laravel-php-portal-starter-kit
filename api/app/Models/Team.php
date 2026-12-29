<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $id
 * @property string $name
 * @property string $description
 * @property bool $active
 * @property int $version
 */
#[Fillable(['name', 'description', 'active'])]
final class Team extends Model
{
    use HasUuids;

    protected function casts(): array
    {
        return ['active' => 'boolean', 'version' => 'integer'];
    }
}
