<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['team_id', 'name', 'active'])]
final class TeamRole extends Model
{
    use HasUuids;

    protected function casts(): array
    {
        return ['active' => 'boolean'];
    }
}
