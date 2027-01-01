<?php

namespace App\Services\Announcements;

use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Modules\Addons\AddonRuntimeAdapter;
use App\Settings\AnnouncementSettings;
use Illuminate\Support\Facades\Route;

final class AnnouncementAddonAdapter implements AddonRuntimeAdapter
{
    public function __construct(private readonly AnnouncementDeploymentReadiness $readiness) {}

    public function key(): AddonKey
    {
        return AddonKey::News;
    }

    public function settingsClass(): string
    {
        return AnnouncementSettings::class;
    }

    public function applicationPermissions(): array
    {
        return array_keys(AnnouncementPermissionCatalog::APPLICATION);
    }

    public function teamPermissions(): array
    {
        return array_keys(AnnouncementPermissionCatalog::TEAM);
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
