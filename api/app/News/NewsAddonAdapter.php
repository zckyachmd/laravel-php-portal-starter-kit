<?php

namespace App\News;

use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonRuntimeAdapter;
use App\Settings\NewsSettings;
use Illuminate\Support\Facades\Route;

final class NewsAddonAdapter implements AddonRuntimeAdapter
{
    public function __construct(private readonly NewsDeploymentReadiness $readiness) {}

    public function key(): AddonKey
    {
        return AddonKey::News;
    }

    public function settingsClass(): string
    {
        return NewsSettings::class;
    }

    public function applicationPermissions(): array
    {
        return array_keys(NewsPermissionCatalog::APPLICATION);
    }

    public function teamPermissions(): array
    {
        return array_keys(NewsPermissionCatalog::TEAM);
    }

    public function deploymentAvailable(): bool
    {
        return $this->readiness->available();
    }

    public function settingsRouteKey(): ?string
    {
        return Route::has('api.v1.settings.modules.news.show') ? AddonKey::News->settingsRouteKey() : null;
    }

    public function policyChanged(User $actor, bool $enabled, int $version): void
    {
        $this->readiness->activationChanged($actor, $enabled, $version);
    }
}
