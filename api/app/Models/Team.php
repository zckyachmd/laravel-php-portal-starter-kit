<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $id
 * @property string $name
 * @property string $description
 * @property string|null $icon
 * @property bool $active
 * @property bool $access_requests_open
 * @property int $version
 */
#[Fillable(['name', 'description', 'icon', 'active', 'access_requests_open'])]
final class Team extends Model
{
    use HasUuids;

    protected function casts(): array
    {
        return ['active' => 'boolean', 'access_requests_open' => 'boolean', 'version' => 'integer'];
    }
}
