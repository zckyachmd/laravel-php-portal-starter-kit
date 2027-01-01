<?php

namespace App\Services\Modules\Addons;

use App\Enums\Modules\AddonKey;
use App\Models\User;
use Spatie\LaravelSettings\Settings;

/** Code-registered runtime implementation only; never instantiated from request strings. */
interface AddonRuntimeAdapter
{
    public function key(): AddonKey;

    /** @return class-string<Settings> */
    public function settingsClass(): string;

    /** @return list<string> */
    public function applicationPermissions(): array;

    /** @return list<string> */
    public function teamPermissions(): array;

    public function deploymentAvailable(): bool;

    /** Registered settings route key only; null for staged or missing routes. */
    public function settingsRouteKey(): ?string;

    /** Called within the same transaction; adapters must schedule any invalidation after commit. */
    public function policyChanged(User $actor, bool $enabled, int $version): void;
}
