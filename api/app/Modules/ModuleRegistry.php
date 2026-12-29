<?php

namespace App\Modules;

use App\Auth\AccessSettings;
use App\Auth\ApplicationSettings;
use App\Auth\AuthenticationSettings;
use App\Auth\PortalSession;

class ModuleRegistry
{
    public const VIEW = 'modules.view';

    public const MANAGE = 'modules.manage';

    public const LEGACY_ICONS = ['book', 'records', 'tasks', 'dashboard', 'teams', 'roles', 'users', 'modules', 'settings', 'folder', 'group', 'cog', 'shield', 'user-plus'];

    public const ICONS = [...self::LEGACY_ICONS, ...LucideIcons::KEYS];

    /** @return list<array{key:string,label_en:string,label_id:string,description_en:string,description_id:string,scope:string,availability:string,route_key:?string,permission:?string,icon:string,protected:bool,shown:bool}> */
    public function modules(): array
    {
        return [
            $this->module('dashboard', 'Dashboard', 'Dasbor', 'Application home and status.', 'Beranda dan status aplikasi.', 'dashboard', PortalSession::ENTRY_PERMISSION, 'dashboard'),
            $this->module('teams', 'Teams', 'Tim', 'Team administration is planned, not available yet.', 'Pengelolaan tim belum tersedia.', null, null, 'teams'),
            $this->module('roles', 'Roles', 'Peran', 'Role management is planned, not available yet.', 'Pengelolaan peran belum tersedia.', null, null, 'roles'),
            $this->module('users', 'Users', 'Pengguna', 'User administration is planned, not available yet.', 'Pengelolaan pengguna belum tersedia.', null, null, 'users'),
            $this->module('modules', 'Modules', 'Modul', 'Inspect registered modules and navigation.', 'Lihat modul terdaftar dan navigasi.', 'modules', self::VIEW, 'modules'),
            $this->module('settings-application', 'Application', 'Aplikasi', 'Application identity and defaults.', 'Identitas dan pengaturan bawaan aplikasi.', 'settings-application', ApplicationSettings::VIEW, 'cog'),
            $this->module('settings-authentication', 'Authentication', 'Autentikasi', 'Authentication policy.', 'Kebijakan autentikasi.', 'settings-authentication', AuthenticationSettings::VIEW, 'shield'),
            $this->module('settings-access-registration', 'Access & registration', 'Akses & pendaftaran', 'Registration and account recovery policy.', 'Kebijakan pendaftaran dan pemulihan akun.', 'settings-access-registration', AccessSettings::VIEW, 'user-plus'),
        ];
    }

    /** @return array{key:string,label_en:string,label_id:string,description_en:string,description_id:string,scope:string,availability:string,route_key:?string,permission:?string,icon:string,protected:bool,shown:bool} */
    protected function module(string $key, string $en, string $id, string $descriptionEn, string $descriptionId, ?string $route, ?string $permission, string $icon, bool $protected = true, string $scope = 'global'): array
    {
        return ['key' => $key, 'label_en' => $en, 'label_id' => $id, 'description_en' => $descriptionEn, 'description_id' => $descriptionId, 'scope' => $scope, 'availability' => $route !== null ? 'available' : 'unavailable', 'route_key' => $route, 'permission' => $permission, 'icon' => $icon, 'protected' => $protected, 'shown' => $route !== null];
    }

    /** @return list<array{id:string,kind:string,parent_id:?string,position:int,label_en:string,label_id:string,icon:?string,module_key:?string,shown:bool,locked:bool}> */
    public function defaults(): array
    {
        $tree = [
            $this->container('workspace', 'group', null, 0, 'Workspace', 'Ruang kerja', null),
            $this->container('administration', 'group', null, 1, 'Administration', 'Administrasi', null),
            $this->container('settings', 'folder', 'administration', 4, 'Settings', 'Pengaturan', 'settings'),
        ];
        $parents = [
            'dashboard' => ['workspace', 0],
            'teams' => ['administration', 0],
            'roles' => ['administration', 1],
            'users' => ['administration', 2],
            'modules' => ['administration', 3],
            'settings-application' => ['settings', 0],
            'settings-authentication' => ['settings', 1],
            'settings-access-registration' => ['settings', 2],
        ];
        $nextWorkspacePosition = 1;
        foreach ($this->modules() as $module) {
            [$parent, $position] = $parents[$module['key']] ?? ['workspace', $nextWorkspacePosition++];
            $tree[] = [
                'id' => $module['key'], 'kind' => 'link', 'parent_id' => $parent, 'position' => $position,
                'label_en' => $module['label_en'], 'label_id' => $module['label_id'], 'icon' => $module['icon'],
                'module_key' => $module['key'], 'shown' => $module['shown'], 'locked' => $module['protected'] || $module['availability'] !== 'available',
            ];
        }

        return $tree;
    }

    /** @return array{id:string,kind:string,parent_id:?string,position:int,label_en:string,label_id:string,icon:?string,module_key:?string,shown:bool,locked:bool} */
    private function container(string $id, string $kind, ?string $parent, int $position, string $en, string $localized, ?string $icon): array
    {
        return ['id' => $id, 'kind' => $kind, 'parent_id' => $parent, 'position' => $position, 'label_en' => $en, 'label_id' => $localized, 'icon' => $icon, 'module_key' => null, 'shown' => true, 'locked' => true];
    }
}
