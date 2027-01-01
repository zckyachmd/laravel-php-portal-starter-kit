<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use LogicException;
use Spatie\Activitylog\Models\Activity as SpatieActivity;

final class Activity extends SpatieActivity
{
    use HasUuids;

    protected $hidden = ['properties', 'attribute_changes'];

    protected function casts(): array
    {
        return [...parent::casts(), 'activity_visible' => 'boolean', 'audit_visible' => 'boolean', 'revision' => 'integer'];
    }

    protected static function booted(): void
    {
        self::updating(fn () => throw new LogicException('Activity evidence is append-only.'));
        self::deleting(fn () => throw new LogicException('Activity evidence is append-only.'));
    }
}
