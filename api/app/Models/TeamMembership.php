<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['team_id', 'user_id', 'active', 'team_admin'])]
final class TeamMembership extends Model
{
    use HasUuids;

    protected function casts(): array
    {
        return ['active' => 'boolean', 'team_admin' => 'boolean'];
    }
}
