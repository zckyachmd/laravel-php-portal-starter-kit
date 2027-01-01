<?php

namespace App\Services\Modules;

use App\Enums\Installation\TeamsMode;
use App\Services\Auth\PortalSession;
use App\Services\Installation\InstallationProfile;
use App\Services\Settings\AccessSettings;
use App\Services\Settings\ApplicationSettings;
use App\Services\Settings\AuthenticationSettings;

class ModuleRegistry
{
    public const VIEW = 'modules.view';

    public const MANAGE = 'modules.manage';

    public const LEGACY_ICONS = ['book', 'records', 'tasks', 'dashboard', 'teams', 'roles', 'users', 'modules', 'settings', 'folder', 'group', 'cog', 'shield', 'user-plus'];

    public const ICONS = [...self::LEGACY_ICONS, ...LucideIcons::KEYS];

    /** @return list<array{key:string,label_en:string,label_id:string,description_en:string,description_id:string,scope:string,availability:string,route_key:?string,permission:?string,permission_any_of?:list<string>,icon:string,protected:bool,shown:bool}> */
    public function modules(): array
    {
        $teams = app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace;

        return [
            $this->module('dashboard', 'Dashboard', 'Dasbor', 'Application home and status.', 'Beranda dan status aplikasi.', 'dashboard', PortalSession::ENTRY_PERMISSION, 'dashboard'),
            $teams
                ? $this->module('teams', 'Teams', 'Tim', 'Manage team workspaces and scoped memberships.', 'Kelola ruang kerja tim dan keanggotaan sesuai lingkup.', 'teams', 'teams.view', 'teams')
                : $this->module('teams', 'Teams', 'Tim', 'Team workspaces are not installed in this product.', 'Ruang kerja tim tidak dipasang pada produk ini.', null, null, 'teams'),
            $teams
                ? [...$this->module('roles', 'Roles', 'Peran', 'Manage authorized application and team role definitions.', 'Kelola definisi peran aplikasi dan tim yang diizinkan.', 'roles', null, 'roles'), 'permission_any_of' => ['roles.view', 'teams.roles.manage']]
                : $this->module('roles', 'Roles', 'Peran', 'Manage application role definitions and grants.', 'Kelola definisi peran dan izin aplikasi.', 'roles', 'roles.view', 'roles'),
            $this->module('users', 'Users', 'Pengguna', 'Manage registered application accounts.', 'Kelola akun aplikasi yang terdaftar.', 'users', 'users.view', 'users'),
            $this->module('modules', 'Modules', 'Modul', 'Inspect registered modules and navigation.', 'Lihat modul terdaftar dan navigasi.', 'modules', self::VIEW, 'modules'),
            $this->module('settings-application', 'Application', 'Aplikasi', 'Application identity and defaults.', 'Identitas dan pengaturan bawaan aplikasi.', 'settings-application', ApplicationSettings::VIEW, 'cog'),
            [...$this->module('settings-authentication', 'Authentication', 'Autentikasi', 'Authentication, registration, access and account recovery policy.', 'Kebijakan autentikasi, pendaftaran, akses dan pemulihan akun.', 'settings-authentication', null, 'shield'), 'permission_any_of' => [AuthenticationSettings::VIEW, AccessSettings::VIEW]],
            [...$this->module('logs', 'Logs', 'Log', 'Scoped activity and audit history.', 'Riwayat aktivitas dan audit sesuai lingkup.', 'logs', null, 'lucide:list-checks'), 'permission_any_of' => ['activity.view', 'audit.view']],
            $this->module('analytics', 'Analytics', 'Analitik', 'Aggregate module usage and service behavior.', 'Penggunaan modul dan perilaku layanan secara agregat.', 'analytics', 'analytics.view', 'lucide:chart-no-axes-combined'),
            $this->module('settings-operations', 'Operations', 'Operasi', 'Manage aggregate analytics and export policies.', 'Kelola kebijakan analitik agregat dan ekspor.', 'settings-operations', 'settings.operations.view', 'lucide:sliders-horizontal'),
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
            $this->container('administration', 'group', null, 1, 'Management', 'Manajemen', null),
            $this->container('settings', 'folder', 'operations', 2, 'Settings', 'Pengaturan', 'settings'),
            $this->container('operations', 'group', null, 2, 'System', 'Sistem', null),
        ];
        $parents = [
            'dashboard' => ['workspace', 0], 'teams' => ['administration', 0], 'roles' => ['administration', 1],
            'users' => ['administration', 2], 'modules' => ['administration', 3],
            'settings-application' => ['settings', 0], 'settings-authentication' => ['settings', 1], 'settings-operations' => ['settings', 2],
            'analytics' => ['operations', 0], 'logs' => ['operations', 1],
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

    /** @param list<string> $actual
     * @param  list<string>  $expected
     */
    public function acceptsProtectedOrder(string $parent, array $actual, array $expected): bool
    {
        // Preserve existing validated layouts with the previous Logs-first order.
        return $actual === $expected
            || (static::class === self::class && $parent === 'operations'
                && $expected === ['analytics', 'logs', 'settings']
                && $actual === ['logs', 'analytics', 'settings']);
    }

    /** @return array{id:string,kind:string,parent_id:?string,position:int,label_en:string,label_id:string,icon:?string,module_key:?string,shown:bool,locked:bool} */
    private function container(string $id, string $kind, ?string $parent, int $position, string $en, string $localized, ?string $icon): array
    {
        return ['id' => $id, 'kind' => $kind, 'parent_id' => $parent, 'position' => $position, 'label_en' => $en, 'label_id' => $localized, 'icon' => $icon, 'module_key' => null, 'shown' => true, 'locked' => true];
    }
}
