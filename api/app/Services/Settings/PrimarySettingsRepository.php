<?php

namespace App\Services\Settings;

use Illuminate\Database\Eloquent\Builder;
use Spatie\LaravelSettings\SettingsRepositories\DatabaseSettingsRepository;

final class PrimarySettingsRepository extends DatabaseSettingsRepository
{
    public function getBuilder(): Builder
    {
        $builder = parent::getBuilder();
        $builder->getQuery()->useWritePdo();

        return $builder;
    }
}
