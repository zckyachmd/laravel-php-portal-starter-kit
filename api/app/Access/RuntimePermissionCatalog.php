<?php

namespace App\Access;

use App\Auth\PortalSession;
use App\Chat\ChatPermissionCatalog;
use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;
use App\Models\User;
use App\Modules\Addons\AddonKey;
use App\Modules\Addons\AddonPermissions;
use App\News\NewsPermissionCatalog;

/** Live role editing/assignment only. Never consumed by migrations or historical bootstrap. */
final class RuntimePermissionCatalog
{
    /** @return array<string,array{label_en:string,label_id:string,group:string,requires:list<string>}> */
    public static function global(): array
    {
        return PermissionCatalog::availableGlobal() + self::addonGlobal(AddonKey::Chat) + self::addonGlobal(AddonKey::News);
    }

    /** @return array<string,array{label_en:string,label_id:string,group:string,requires:list<string>}> */
    public static function addonGlobal(AddonKey $key): array
    {
        $registered = app(AddonPermissions::class);
        if (! $registered->registered($key)) {
            return [];
        }
        $mode = app(InstallationProfile::class)->verifyMarker();
        if ($key === AddonKey::Chat) {
            $definitions = ChatPermissionCatalog::global($mode);
        } else {
            $labels = self::newsLabels();
            $definitions = [];
            foreach (NewsPermissionCatalog::SETTINGS + NewsPermissionCatalog::APPLICATION as $permission => $requires) {
                [$en, $id] = $labels[$permission];
                $definitions[$permission] = ['label_en' => $en, 'label_id' => $id, 'group' => str_starts_with($permission, 'settings.') ? 'settings' : 'announcements', 'requires' => $requires];
            }
        }

        return array_intersect_key($definitions, array_flip($registered->application($key)));
    }

    /** @return array<string,array{label_en:string,label_id:string,requires:list<string>,delegate:string}> */
    public static function team(): array
    {
        if (app(InstallationProfile::class)->verifyMarker() !== TeamsMode::TeamWorkspace) {
            return [];
        }
        $registered = app(AddonPermissions::class);
        $result = PermissionCatalog::availableTeam();
        if ($registered->registered(AddonKey::Chat)) {
            $result += array_intersect_key(ChatPermissionCatalog::team(TeamsMode::TeamWorkspace), array_flip($registered->team(AddonKey::Chat)));
        }
        if ($registered->registered(AddonKey::News)) {
            $labels = self::newsLabels();
            $allowed = array_flip($registered->team(AddonKey::News));
            $application = self::addonGlobal(AddonKey::News);
            foreach (NewsPermissionCatalog::TEAM as $permission => $requires) {
                $delegate = substr($permission, strlen('team.'));
                if (! isset($allowed[$permission], $application[$delegate])) {
                    continue;
                }
                [$en, $id] = $labels[$delegate];
                $result[$permission] = ['label_en' => 'Team: '.$en, 'label_id' => 'Tim: '.$id, 'requires' => $requires, 'delegate' => $delegate];
            }
        }

        return $result;
    }

    /** Exact currently eligible primary-DB authority for optional global grants. */
    public static function canDelegateGlobal(User $actor, string $key): bool
    {
        if (isset(PermissionCatalog::availableGlobal()[$key])) {
            return true; // Existing callers retain their original legacy checks.
        }
        $definition = self::global()[$key] ?? null;
        if ($definition === null) {
            return false;
        }

        return AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, $key, ...$definition['requires']])->where('users.id', $actor->getKey())->exists();
    }

    public static function canDelegateTeam(User $actor, string $key): bool
    {
        if (isset(PermissionCatalog::availableTeam()[$key])) {
            return true;
        }
        $definition = self::team()[$key] ?? null;

        return $definition !== null
            && self::canDelegateGlobal($actor, $definition['delegate'])
            && AppAdminInvariant::eligibleAccountsWithPermissions([PortalSession::ENTRY_PERMISSION, 'teams.view'])->where('users.id', $actor->getKey())->exists();
    }

    /** @return array<string,array{string,string}> */
    private static function newsLabels(): array
    {
        return [
            'settings.announcements.view' => ['View Announcement settings', 'Lihat pengaturan pengumuman'],
            'settings.announcements.manage' => ['Manage Announcement settings', 'Kelola pengaturan pengumuman'],
            'settings.announcements.activate' => ['Activate Announcements module', 'Aktifkan modul Pengumuman'],
            'announcements.view' => ['View announcements', 'Lihat pengumuman'],
            'announcements.manage' => ['Manage announcement drafts', 'Kelola draf pengumuman'],
            'announcements.publish' => ['Publish announcements', 'Terbitkan pengumuman'],
            'announcements.archive' => ['Archive announcements', 'Arsipkan pengumuman'],
            'announcements.delivery.view' => ['View delivery status', 'Lihat status pengiriman'],
        ];
    }
}
