<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['team_id', 'membership_id', 'team_role_id'])]
final class TeamRoleAssignment extends Model
{
    use HasUuids;
}
