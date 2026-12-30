<?php

namespace App\Modules;

class ModuleRegistry
{
    public const VIEW = 'modules.view';

    public const MANAGE = 'modules.manage';

    public const LEGACY_ICONS = ['book', 'records', 'tasks', 'dashboard', 'teams', 'roles', 'users', 'modules', 'settings', 'folder', 'group', 'cog', 'shield', 'user-plus'];

    public const ICONS = [...self::LEGACY_ICONS, ...LucideIcons::KEYS];

    /** @return list<array{key:string,label_en:string,label_id:string,description_en:string,description_id:string,scope:string,availability:string,route_key:?string,permission:?string,permission_any_of?:list<string>,icon:string,protected:bool,shown:bool}> */
    public function modules(): array
    {
        return (new RuntimeSettingsNavigationRegistry)->modules();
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
        // Only the live catalogue recognizes its previous default order in saved custom layouts.
        // Frozen historical registries continue enforcing their exact original ordering.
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
