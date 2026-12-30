<?php

namespace App\Modules;

use App\Installation\InstallationProfile;
use App\Installation\TeamsMode;

final class RuntimeSettingsNavigationRegistry extends ModuleRegistry
{
    public function modules(): array
    {
        $modules = array_map(function (array $module): array {
            if ($module['key'] === 'roles' && app(InstallationProfile::class)->verifyMarker() === TeamsMode::TeamWorkspace) {
                $module['description_en'] = 'Manage authorized application and team role definitions.';
                $module['description_id'] = 'Kelola definisi peran aplikasi dan tim yang diizinkan.';
                $module['permission'] = null;
                $module['permission_any_of'] = ['roles.view', 'teams.roles.manage'];
            }

            return $module;
        }, (new OperationsNavigationRegistry)->modules());

        return [...$modules,
            $this->module('settings-operations', 'Operations', 'Operasi', 'Manage aggregate analytics and export policies.', 'Kelola kebijakan analitik agregat dan ekspor.', 'settings-operations', 'settings.operations.view', 'lucide:sliders-horizontal')];
    }

    public function defaults(): array
    {
        $tree = array_map(function (array $node): array {
            if ($node['id'] === 'administration') {
                $node['label_en'] = 'Management';
                $node['label_id'] = 'Manajemen';
            } elseif ($node['id'] === 'operations') {
                $node['label_en'] = 'System';
                $node['label_id'] = 'Sistem';
            } elseif ($node['id'] === 'settings') {
                $node['parent_id'] = 'operations';
                $node['position'] = 2;
            }

            return $node;
        }, (new OperationsNavigationRegistry)->defaults());

        return [...$tree,
            ['id' => 'settings-operations', 'kind' => 'link', 'parent_id' => 'settings', 'position' => 2, 'label_en' => 'Operations', 'label_id' => 'Operasi', 'icon' => 'lucide:sliders-horizontal', 'module_key' => 'settings-operations', 'shown' => true, 'locked' => true]];
    }
}
