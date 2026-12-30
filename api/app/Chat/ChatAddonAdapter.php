<?php

namespace App\Chat;

use App\Chat\Crypto\ChatKeySource;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Modules\Addons\AddonActivationRequirements;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonRuntimeAdapter;
use App\Services\Settings\RuntimeSettings;
use App\Settings\ChatSettings;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Throwable;

/** Explicit direct-runtime subset only. No registration of unimplemented channel/oversight grants. */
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

        return array_values(array_intersect($direct, array_keys(ChatPermissionCatalog::global($mode))));
    }

    public function teamPermissions(): array
    {
        $mode = $this->profile->verifyMarker();

        return array_values(array_intersect(['team.chat.view', 'team.chat.send', 'team.chat.dm.create'], array_keys(ChatPermissionCatalog::team($mode))));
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
            foreach (['chat_conversations', 'chat_participants', 'chat_messages', 'chat_message_operations', 'chat_mentions'] as $table) {
                if (! Schema::hasTable($table)) {
                    return false;
                }
            }
            if (! Schema::hasColumns('chat_participants', ['admitted_access_revision', 'admitted_auth_policy_version', 'admitted_chat_policy_version', 'admitted_security_version'])) {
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
        return null; // Chat-specific configuration page/route remains pending; common activation is real.
    }

    public function policyChanged(User $actor, bool $enabled, int $version): void
    {
        // Canonical CAS revision seals stale admissions. Dedicated Chat realtime/delivery/event
        // adapters remain unwired; protected HTTP revalidates exact policy on every request.
    }
}
