<?php

namespace App\Services\Chat;

use App\Enums\Installation\TeamsMode;
use App\Enums\Modules\AddonKey;
use App\Models\User;
use App\Services\Chat\Crypto\ChatKeySource;
use App\Services\Installation\InstallationProfile;
use App\Services\Modules\Addons\AddonActivationRequirements;
use App\Services\Modules\Addons\AddonRuntimeAdapter;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use Illuminate\Support\Facades\Route;
use Throwable;

/** Explicit direct and installed space metadata/admission capabilities; no oversight grants. */
final class ChatAddonAdapter implements AddonActivationRequirements, AddonRuntimeAdapter
{
    public function __construct(private readonly InstallationProfile $profile, private readonly ChatKeySource $keys, private readonly RuntimeSettings $settings) {}

    public function key(): AddonKey
    {
        return AddonKey::Chat;
    }

    public function settingsClass(): string
    {
        return ChatSettings::class;
    }

    public function applicationPermissions(): array
    {
        $mode = $this->profile->verifyMarker();
        $direct = $mode === TeamsMode::SingleWorkspace ? ['chat.view', 'chat.send', 'chat.dm.create'] : ['teams.chat.view', 'teams.chat.send', 'teams.chat.dm.create'];

        if ($mode === TeamsMode::TeamWorkspace) {
            foreach (['channels', 'groups'] as $kind) {
                foreach (['view', 'send', 'create', 'manage'] as $action) {
                    $direct[] = 'teams.chat.'.$kind.'.'.$action;
                }
            }
        }

        return array_values(array_intersect($direct, array_keys(ChatPermissionCatalog::global($mode))));
    }

    public function teamPermissions(): array
    {
        $mode = $this->profile->verifyMarker();

        $direct = ['team.chat.view', 'team.chat.send', 'team.chat.dm.create'];
        if ($mode === TeamsMode::TeamWorkspace) {
            foreach (['channels', 'groups'] as $kind) {
                foreach (['view', 'send', 'create', 'manage'] as $action) {
                    $direct[] = 'team.chat.'.$kind.'.'.$action;
                }
            }
        }

        return array_values(array_intersect($direct, array_keys(ChatPermissionCatalog::team($mode))));
    }

    public function deploymentAvailable(): bool
    {
        try {
            $mode = $this->profile->verifyMarker();
            $policy = $this->settings->read(ChatSettings::class);
            $prefix = $mode === TeamsMode::TeamWorkspace ? 'api.v1.workspace.chat.' : 'api.v1.chat.';
            if (! $policy->dm_enabled || ! Route::has([$prefix.'direct.create', $prefix.'direct.index', $prefix.'direct.recipients', $prefix.'direct.readmit', $prefix.'messages.index', $prefix.'messages.store', $prefix.'messages.update', $prefix.'messages.destroy'])) {
                return false;
            }

            return $this->keys->ring() !== null;
        } catch (Throwable) {
            return false;
        }
    }

    public function additionalActivationPermissions(): array
    {
        return ['settings.chat.manage'];
    }

    public function settingsRouteKey(): ?string
    {
        return Route::has('api.v1.settings.modules.chat.show') ? 'settings-modules-chat' : null;
    }

    public function policyChanged(User $actor, bool $enabled, int $version): void
    {
        // Canonical CAS revision seals stale admissions. Dedicated Chat realtime/delivery/event
        // adapters remain unwired; protected HTTP revalidates exact policy on every request.
    }
}
